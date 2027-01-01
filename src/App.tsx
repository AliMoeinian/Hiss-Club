import React, { useCallback, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';
const WriterPage = React.lazy(() =>
  import('./pages/WriterPage').then((m) => ({ default: m.WriterPage })),
);
import pages from './publicPages.json';
import { Boundary } from './components/Recovery';
import { QuietCurtain, type CurtainRequest } from './components/QuietCurtain';
import { loadProfile, saveProfile } from './lib/storage';
import type { LocalProfile } from './types';

function shouldPlayBootCurtain(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p === '/' || p === '/welcome' || p === '/welcome/';
}

const PUBLIC_NAV_LABELS: Record<string, string> = {
  help: 'راهنما',
  proposal: 'راهنمای پروپوزال',
  privacy: 'حریم خصوصی',
  terms: 'شرایط استفاده',
  contact: 'تماس',
  about: 'درباره ما',
  faq: 'پرسش‌های متداول',
};

function PublicDocLayout({
  slug,
  title,
  paragraphs,
}: {
  slug: string;
  title: string;
  paragraphs: string[];
}) {
  const toFa = (n: number) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  const eyebrow = PUBLIC_NAV_LABELS[slug] || (slug === '404' ? 'خطای ۴۰۴' : 'هیس‌کلاب');
  return (
    <div className="hiss-doc-page paper-grain" dir="rtl">
      <header className="hiss-doc-header">
        <a className="hiss-doc-brand" href="/">
          <span className="hiss-doc-brand-mark">
            هیس<span>!</span>
          </span>
          <span className="hiss-doc-brand-tag">در سکوت بنویس</span>
        </a>
        <a className="hiss-doc-back-btn" href="/">
          بازگشت به هیس!
        </a>
      </header>
      <main className="hiss-doc-main">
        <section className="hiss-doc-card">
          <span className="hiss-doc-eyebrow">{eyebrow}</span>
          <h1 className="hiss-doc-title">{title}</h1>
          {slug === 'faq' ? (
            <div className="hiss-doc-faq-list">
              {paragraphs.map((line) => {
                const idx = line.indexOf('؟');
                if (idx > 0) {
                  return (
                    <article className="hiss-doc-faq" key={line}>
                      <h2 className="hiss-doc-faq-q">{line.slice(0, idx + 1).trim()}</h2>
                      <p className="hiss-doc-faq-a">{line.slice(idx + 1).trim()}</p>
                    </article>
                  );
                }
                return (
                  <article className="hiss-doc-faq" key={line}>
                    <p className="hiss-doc-faq-a">{line}</p>
                  </article>
                );
              })}
            </div>
          ) : slug === 'help' || slug === 'proposal' ? (
            <div className="hiss-doc-prose">
              {paragraphs.map((line, i) => (
                <div className="hiss-doc-step" key={line}>
                  <span className="hiss-doc-step-num" aria-hidden="true">
                    {toFa(i + 1)}
                  </span>
                  <p className="hiss-doc-step-text">{line}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="hiss-doc-prose">
              {paragraphs.map((line) => (
                <p className="hiss-doc-para" key={line}>
                  {line}
                </p>
              ))}
            </div>
          )}
          {slug === 'contact' && (
            <div className="hiss-doc-cta-wrap">
              <a
                className="hiss-doc-cta"
                href="https://alimoeinian.top"
                target="_blank"
                rel="noopener noreferrer"
              >
                alimoeinian.top ↗
              </a>
            </div>
          )}
          {slug === '404' && (
            <div className="hiss-doc-cta-wrap">
              <a className="hiss-doc-back-btn" href="/">
                رفتن به صفحه اصلی
              </a>
            </div>
          )}
        </section>
        <nav className="hiss-doc-nav" aria-label="صفحه‌های راهنما">
          {Object.keys(pages).map((key) => (
            <a
              key={key}
              className="hiss-doc-pill"
              href={`/${key}/`}
              aria-current={key === slug ? 'page' : undefined}
            >
              {PUBLIC_NAV_LABELS[key] || key}
            </a>
          ))}
        </nav>
      </main>
      <footer className="hiss-doc-footer">
        ساخته‌شده با عشق برای همه کسانی که دوست دارن بنویسند. ·{' '}
        <a href="https://alimoeinian.top" target="_blank" rel="noopener noreferrer">
          alimoeinian.top
        </a>
      </footer>
    </div>
  );
}

function AppRoutes() {
  const [profile, setProfile] = useState<LocalProfile | null>(() => loadProfile());
  const navigate = useNavigate();
  const location = useLocation();
  const nextCurtainId = useRef(1);
  const [curtain, setCurtain] = useState<CurtainRequest | null>(() =>
    shouldPlayBootCurtain() ? { id: 1, mode: 'boot' } : null,
  );

  const handleCurtainDone = useCallback((id: number) => {
    setCurtain((curr) => (curr && curr.id === id ? null : curr));
  }, []);

  const handleEnter = useCallback(
    (name: string, degree?: LocalProfile['degree']) => {
      let saved: LocalProfile;
      try {
        saved = saveProfile(name, degree);
      } catch {
        alert('مرورگر اجازه ذخیره محلی نمی‌دهد. پیش از شروع دسترسی حافظه را بررسی کنید.');
        return;
      }
      const id = ++nextCurtainId.current;
      setCurtain({
        id,
        mode: 'enter',
        name: saved.name,
        onMidpoint: () => {
          setProfile(saved);
          navigate('/');
        },
      });
    },
    [navigate],
  );

  const handleExitToLanding = useCallback(() => {
    const id = ++nextCurtainId.current;
    setCurtain({
      id,
      mode: 'exit',
      onMidpoint: () => {
        navigate('/welcome');
      },
    });
  }, [navigate]);

  return (
    <>
      <QuietCurtain request={curtain} onDone={handleCurtainDone} />
      <Routes location={location}>
        <Route
          path="/"
          element={
            profile ? (
              <React.Suspense
                fallback={
                  <div role="status" className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[var(--bg)] text-[var(--ink-muted)]">
                    <div className="w-8 h-[2px] rounded-full bg-[var(--accent)] animate-pulse" />
                    <span className="text-xs font-medium">در حال آماده‌سازی…</span>
                  </div>
                }
              >
                <WriterPage
                  profile={profile}
                  onRenameProfile={(name, degree) => {
                    try {
                      setProfile(saveProfile(name, degree));
                    } catch {
                      alert('نام ذخیره نشد');
                    }
                  }}
                  onResetAccount={() => {
                    setProfile(null);
                    navigate('/');
                  }}
                  onExitToLanding={handleExitToLanding}
                />
              </React.Suspense>
            ) : (
              <LandingPage existingName={null} onEnter={handleEnter} />
            )
          }
        />
        <Route
          path="/welcome"
          element={<LandingPage existingName={profile?.name || null} onEnter={handleEnter} />}
        />
        {Object.entries(pages).map(([path, [title, ...paragraphs]]) => (
          <Route
            key={path}
            path={'/' + path}
            element={<PublicDocLayout slug={path} title={title} paragraphs={paragraphs} />}
          />
        ))}
        <Route
          path="*"
          element={
            <PublicDocLayout
              slug="404"
              title="صفحه پیدا نشد"
              paragraphs={[
                'نشانی واردشده در دسترس نیست یا جابه‌جا شده است. می‌توانید به صفحه اصلی هیس‌کلاب برگردید.',
              ]}
            />
          }
        />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Boundary>
        <AppRoutes />
      </Boundary>
    </BrowserRouter>
  );
}
