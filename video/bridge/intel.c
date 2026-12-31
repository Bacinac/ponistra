#include "intel.h"
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <va/va_drm.h>
#include <vpl/mfxdispatcher.h>
#include <vpl/mfxvideo.h>

struct codec {
    int fd;
    VADisplay display;
    mfxLoader loader;
    mfxSession session;
    mfxVideoParam params;
    int ready;
};

void release_device(codec *c) {
    if (!c) return;
    if (c->session) MFXClose(c->session);
    if (c->loader) MFXUnload(c->loader);
    if (c->display) vaTerminate(c->display);
    if (c->fd >= 0) close(c->fd);
    free(c);
}

codec *open_device(void) {
    codec *c = calloc(1, sizeof(*c));
    if (!c) return NULL;
    const char *node = getenv("RENDER_NODE");
    c->fd = open(node ? node : "/dev/dri/renderD128", O_RDWR | O_CLOEXEC);
    int major, minor;
    if (c->fd < 0 || !(c->display = vaGetDisplayDRM(c->fd)) ||
        vaInitialize(c->display, &major, &minor) != VA_STATUS_SUCCESS ||
        !(c->loader = MFXLoad())) goto failed;
    mfxConfig cfg = MFXCreateConfig(c->loader);
    mfxVariant hw = {.Type = MFX_VARIANT_TYPE_U32, .Data.U32 = MFX_IMPL_TYPE_HARDWARE};
    if (!cfg || MFXSetConfigFilterProperty(cfg, (mfxU8 *)"mfxImplDescription.Impl", hw) ||
        MFXCreateSession(c->loader, 0, &c->session) ||
        MFXVideoCORE_SetHandle(c->session, MFX_HANDLE_VA_DISPLAY, c->display)) goto failed;
    c->params.AsyncDepth = 1;
    return c;
failed:
    release_device(c);
    return NULL;
}

static mfxFrameInfo format(int width, int height) {
    return (mfxFrameInfo){
        .Width = (width+15)&~15, .Height = (height+15)&~15,
        .CropW = width, .CropH = height, .FrameRateExtN = 30, .FrameRateExtD = 1,
        .PicStruct = MFX_PICSTRUCT_PROGRESSIVE, .FourCC = MFX_FOURCC_NV12,
        .ChromaFormat = MFX_CHROMAFORMAT_YUV420,
    };
}

// oneVPL owns aligned surfaces. Never leave a Go pointer on an asynchronous queue.
static int transfer(mfxFrameSurface1 *s, uint8_t *bytes, int width, int height, int upload) {
    mfxFrameInfo f = s->Info;
    if (f.FourCC != MFX_FOURCC_NV12 || f.CropX + width > f.Width ||
        f.CropY + height > f.Height || (f.CropX | f.CropY) & 1) return -1;
    mfxStatus st = s->FrameInterface->Map(s, upload ? MFX_MAP_WRITE : MFX_MAP_READ);
    if (st) return st;
    for (int plane = 0; plane < 2; ++plane) {
        uint8_t *row = plane ? s->Data.UV : s->Data.Y;
        row += f.CropX + (f.CropY >> plane) * s->Data.Pitch;
        for (int i = 0; i < (height >> plane); ++i) {
            if (upload) memcpy(row, bytes, width);
            else memcpy(bytes, row, width);
            bytes += width;
            row += s->Data.Pitch;
        }
    }
    return s->FrameInterface->Unmap(s);
}

static int init_status(mfxStatus st) {
    return st == MFX_WRN_INCOMPATIBLE_VIDEO_PARAM ? 0 : st;
}

int encode(codec *c, uint8_t *input, int width, int height, int rate, int key, uint8_t *out, int capacity) {
    mfxVideoParam *p = &c->params;
    int st;
    if (!c->ready) {
        p->IOPattern = MFX_IOPATTERN_IN_VIDEO_MEMORY;
        p->mfx.CodecId = MFX_CODEC_AVC;
        p->mfx.CodecProfile = MFX_PROFILE_AVC_CONSTRAINED_BASELINE;
        p->mfx.FrameInfo = format(width, height);
        p->mfx.TargetUsage = MFX_TARGETUSAGE_BALANCED;
        p->mfx.GopRefDist = 1;
        p->mfx.GopPicSize = 60;
        p->mfx.RateControlMethod = MFX_RATECONTROL_VBR;
        p->mfx.TargetKbps = rate;
        p->mfx.MaxKbps = rate;
        st = init_status(MFXVideoENCODE_Init(c->session, p));
        if (st) return st;
        c->ready = 1;
    }
    mfxFrameSurface1 *s = NULL;
    st = MFXMemory_GetSurfaceForEncode(c->session, &s);
    if (st) return st;
    st = transfer(s, input, width, height, 1);
    mfxSyncPoint sync = NULL;
    mfxBitstream bs = {.Data = out, .MaxLength = capacity};
    mfxEncodeCtrl ctrl = {0};
    if (key) ctrl.FrameType = MFX_FRAMETYPE_I | MFX_FRAMETYPE_IDR | MFX_FRAMETYPE_REF;
    if (!st) st = MFXVideoENCODE_EncodeFrameAsync(c->session, &ctrl, s, &bs, &sync);
    s->FrameInterface->Release(s);
    if (st || !sync) return st ? st : -1;
    st = MFXVideoCORE_SyncOperation(c->session, sync, MFX_INFINITE);
    if (st) return st;
    if (bs.DataOffset) memmove(out, out+bs.DataOffset, bs.DataLength);
    return (int)bs.DataLength;
}

int decode(codec *c, uint8_t *data, int length, uint8_t *out, int *width, int *height) {
    mfxBitstream bs = {.Data = data, .DataLength = length, .MaxLength = length,
                       .DataFlag = MFX_BITSTREAM_COMPLETE_FRAME};
    mfxVideoParam *p = &c->params;
    int st;
    if (!c->ready) {
        p->mfx.CodecId = MFX_CODEC_AVC;
        p->IOPattern = MFX_IOPATTERN_OUT_VIDEO_MEMORY;
        st = MFXVideoDECODE_DecodeHeader(c->session, &bs, p);
        if (st) return st;
        mfxFrameInfo f = p->mfx.FrameInfo;
        if (f.Width > 1920 || f.Height > 1920 || f.Width*f.Height > 1920*1088 ||
            f.FourCC != MFX_FOURCC_NV12) return -1;
        p->mfx.DecodedOrder = 0;
        p->mfx.EnableReallocRequest = MFX_CODINGOPTION_OFF;
        st = init_status(MFXVideoDECODE_Init(c->session, p));
        if (st) return st;
        c->ready = 1;
        bs.DataOffset = 0;
        bs.DataLength = length;
    }
    mfxFrameSurface1 *s = NULL;
    mfxSyncPoint sync = NULL;
    st = MFXVideoDECODE_DecodeFrameAsync(c->session, &bs, NULL, &s, &sync);
    if (st == MFX_ERR_MORE_DATA) return 0;
    if (!st && s && sync) {
        st = MFXVideoCORE_SyncOperation(c->session, sync, MFX_INFINITE);
        int w = s->Info.CropW, h = s->Info.CropH;
        if (w < 2 || h < 2 || w > 1920 || h > 1920 || w*h > 1920*1080 || (w|h)&1) st = -1;
        if (!st) st = transfer(s, out, w, h, 0);
        *width = w;
        *height = h;
    } else if (!st) st = -1;
    if (s) s->FrameInterface->Release(s);
    return st ? st : 1;
}

int scale(codec *c, uint8_t *data, int w, int h, uint8_t *out, int width, int height) {
    mfxVideoParam *p = &c->params;
    int st;
    if (!c->ready) {
        p->IOPattern = MFX_IOPATTERN_IN_VIDEO_MEMORY | MFX_IOPATTERN_OUT_VIDEO_MEMORY;
        p->vpp.In = format(w, h);
        p->vpp.Out = format(width, height);
        st = init_status(MFXVideoVPP_Init(c->session, p));
        if (st) return st;
        c->ready = 1;
    }
    mfxFrameSurface1 *src = NULL, *dst = NULL;
    mfxSyncPoint sync = NULL;
    st = MFXMemory_GetSurfaceForVPP(c->session, &src);
    if (st) return st;
    st = MFXMemory_GetSurfaceForVPPOut(c->session, &dst);
    if (!st) st = transfer(src, data, w, h, 1);
    if (!st) st = MFXVideoVPP_RunFrameVPPAsync(c->session, src, dst, NULL, &sync);
    if (!st && sync) st = MFXVideoCORE_SyncOperation(c->session, sync, MFX_INFINITE);
    else if (!st) st = -1;
    if (!st) st = transfer(dst, out, width, height, 0);
    src->FrameInterface->Release(src);
    if (dst) dst->FrameInterface->Release(dst);
    return st;
}
