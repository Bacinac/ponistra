import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { getJson } from './api';
import { Frame, Loading } from './frame';
import { useWide } from './split';
import { HelpContents, HelpOverview, type HelpSection } from './helpParts';
import { screenArticle, type HelpScreen } from './helpScreens';
import { useI18n } from './i18n';
import { shortcutLabel } from './keys';
import { useDark } from './theme';
import { IconLink } from './controls';

interface Contents {
  sections: HelpSection[];
  screens: HelpScreen[];
}

interface Article {
  id: string;
  title: string;
  summary: string;
  html: string;
}

function useContents() {
  const { language } = useI18n();
  return useQuery({
    queryKey: ['help', language],
    queryFn: () => getJson<Contents>(`/api/help?lang=${language}`),
  });
}

/** An article's HTML comes from the release's own help. What depends on the reader is settled
    here: the shortcut on their kind of device, the picture in their language and scheme. */
function Body({ html }: { html: string }) {
  const { language } = useI18n();
  const dark = useDark();
  const navigate = useNavigate();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = body.current;
    if (!root) return;
    for (const keys of root.querySelectorAll<HTMLElement>('kbd[data-keys]')) {
      keys.textContent = shortcutLabel(keys.dataset.keys!);
    }
    for (const shot of root.querySelectorAll<HTMLImageElement>('img[data-shot]')) {
      shot.src = `/help-shots/${shot.dataset.shot}.${language}.${dark ? 'dark' : 'light'}.webp`;
    }
  }, [html, language, dark]);
  return (
    <div
      ref={body}
      className="ponistra-help"
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest('a');
        const to = link?.getAttribute('href');
        if (!to?.startsWith('/')) return;
        event.preventDefault();
        void navigate(to);
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function HelpPage() {
  const { t, language } = useI18n();
  const wide = useWide();
  const { section, article } = useParams();
  const [params] = useSearchParams();
  const from = params.get('from');
  const contents = useContents();
  const id = section && article ? `${section}/${article}` : null;
  const page = useQuery({
    queryKey: ['help', language, id],
    queryFn: () => getJson<Article>(`/api/help/${id}?lang=${language}`),
    enabled: id !== null,
  });
  if (!id && from && contents.data) {
    const found = screenArticle(contents.data.screens, from);
    return <Navigate to={found ? `/help/${found}` : '/help'} replace />;
  }
  const list = contents.data && <HelpContents sections={contents.data.sections} />;
  return (
    <Frame
      title={id ? (page.data?.title ?? t('help.title')) : t('help.title')}
      folders={false}
      side={wide ? list : undefined}
    >
      {!wide && id && (
        <IconLink label={t('frame.close')} to="/help" className="mb-2">
          <X size={16} aria-hidden />
        </IconLink>
      )}
      {id ? (
        page.data ? (
          <>
            <p className="ponistra-help-summary">{page.data.summary}</p>
            <Body html={page.data.html} />
          </>
        ) : page.isError ? (
          <Navigate to="/help" replace />
        ) : (
          <Loading />
        )
      ) : !contents.data ? (
        <Loading />
      ) : wide ? (
        <HelpOverview sections={contents.data.sections} />
      ) : (
        list
      )}
    </Frame>
  );
}
