import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { standard } from '../standard/registry';
import { Check } from './Check';
import { Flow } from './Flow';
import { Home } from './Home';
import { I18nProvider, useI18n } from './i18n';
import { SessionProvider } from './session';
import { useTheme } from './theme';
import { Toggle } from './ui';

const STANDARD_URL = 'https://marqoom-specs.com';
const SOURCE_URL = 'https://github.com/marqoom-specs/raqim';

type Route = 'home' | 'name' | 'copy' | 'check';

function routeOf(hash: string): Route {
  const path = hash.replace(/^#\/?/, '');
  return path === 'name' || path === 'copy' || path === 'check' ? path : 'home';
}

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeOf(location.hash));
  useEffect(() => {
    const follow = () => {
      setRoute(routeOf(location.hash));
      window.scrollTo({ top: 0 });
    };
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  return route;
}

function Frame() {
  const { t, language, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const route = useRoute();
  const docs = `${STANDARD_URL}${language === 'ar' ? '/ar' : ''}/docs/audio`;

  useEffect(() => {
    document.title = `${t.name} | ${t.otherName}`;
  }, [t]);

  return (
    <div className="page" data-width={route === 'name' || route === 'copy' ? 'wide' : 'reading'}>
      <header className="topbar">
        <a className="brand" href="#/" aria-label={t.nav.home}>
          <img src={`${import.meta.env.BASE_URL}monolith.png`} alt="" width={36} height={36} />
          {t.name}
          <small lang={language === 'ar' ? 'en' : 'ar'}>{t.otherName}</small>
        </a>
        <a className="topbar-link" href={docs} target="_blank" rel="noreferrer">
          {t.nav.standard}
        </a>
        <Toggle
          label={t.nav.languageSwitch}
          direction="ltr"
          value={language}
          onChange={setLanguage}
          options={[
            { value: 'en', label: 'EN', title: 'English' },
            { value: 'ar', label: 'ع', title: 'العربية' },
          ]}
        />
        <Toggle
          label={t.nav.themeSwitch}
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'light', label: <Sun size={16} aria-hidden />, title: t.nav.light },
            { value: 'dark', label: <Moon size={16} aria-hidden />, title: t.nav.dark },
            { value: 'system', label: <Monitor size={16} aria-hidden />, title: t.nav.system },
          ]}
        />
      </header>

      <main>
        {route === 'home' && <Home />}
        {/* A key for each task: going from one to the other starts its steps from the first. */}
        {route === 'name' && <Flow key="name" task="name" />}
        {route === 'copy' && <Flow key="copy" task="copy" />}
        {route === 'check' && <Check />}
      </main>

      <footer className="footer">
        <span>{t.footer.version(__RAQIM_VERSION__)}</span>
        <a href={docs} target="_blank" rel="noreferrer">
          {t.footer.follows(standard.version)}
        </a>
        <a href={SOURCE_URL} target="_blank" rel="noreferrer">
          {t.nav.source}
        </a>
        <a href={`${SOURCE_URL}/issues/new`} target="_blank" rel="noreferrer">
          {t.footer.report}
        </a>
        <a href={`${SOURCE_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">
          {t.footer.license}
        </a>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <SessionProvider>
        <Frame />
      </SessionProvider>
    </I18nProvider>
  );
}
