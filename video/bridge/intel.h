#include <stdint.h>
typedef struct codec codec;
codec *open_device(void);
void release_device(codec *c);
int encode(codec *c, uint8_t *input, int width, int height, int rate, int key, uint8_t *out, int capacity);
int decode(codec *c, uint8_t *data, int length, uint8_t *out, int *width, int *height);
int scale(codec *c, uint8_t *data, int w, int h, uint8_t *out, int width, int height);
