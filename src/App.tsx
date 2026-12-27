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
            element={
              <main className="max-w-2xl mx-auto py-16 px-6 leading-9">
                <h1 className="text-3xl">{title}</h1>
                {paragraphs.map((t) => (
                  <p className="my-5" key={t}>
                    {t}
                  </p>
                ))}
                {path === 'contact' && (
                  <a href="https://alimoeinian.top" rel="noreferrer">
                    alimoeinian.top
                  </a>
                )}
                <p>
                  <a href="/">بازگشت به هیس‌کلاب</a>
                </p>
              </main>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <main className="p-10">
              این صفحه در دسترس نیست. <a href="/">هیس‌کلاب</a>
            </main>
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
