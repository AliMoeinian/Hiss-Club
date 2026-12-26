import React, { useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LandingPage } from './pages/LandingPage';
const WriterPage = React.lazy(() =>
  import('./pages/WriterPage').then((m) => ({ default: m.WriterPage })),
);
import pages from './publicPages.json';
import { Boundary } from './components/Recovery';
import { loadProfile, saveProfile } from './lib/storage';
import type { LocalProfile } from './types';

const PAGE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

// Pure opacity transition on root wrapper avoids re-rasterizing fixed layers & blur headers.
// A dedicated GPU-composited ink bar handles the directional enter/exit motion cleanly at 60fps.
const PageStage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.22, ease: PAGE_EASE }}
    className="relative min-h-screen"
  >
    <motion.div
      aria-hidden="true"
      initial={{ scaleX: 1, opacity: 0.9 }}
      animate={{ scaleX: 0, opacity: 0 }}
      exit={{ scaleX: 1, opacity: 0.7 }}
      transition={{ duration: 0.45, ease: PAGE_EASE }}
      className="no-print pointer-events-none fixed top-0 inset-x-0 h-[2.5px] z-[120] origin-right bg-[var(--accent)] will-change-transform"
    />
    {children}
  </motion.div>
);

function AppRoutes() {
  const [profile, setProfile] = useState<LocalProfile | null>(() => loadProfile());
  const navigate = useNavigate();
  const location = useLocation();

  const handleEnter = (name: string) => {
    let saved: LocalProfile;
    try {
      saved = saveProfile(name);
    } catch {
      alert('مرورگر اجازه ذخیره محلی نمی‌دهد. پیش از شروع دسترسی حافظه را بررسی کنید.');
      return;
    }
    setProfile(saved);
    navigate('/');
  };

  const viewKey = `${location.pathname}:${profile ? 'writer' : 'landing'}`;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <Routes location={location} key={viewKey}>
        <Route
          path="/"
          element={
            <PageStage>
              {profile ? (
                <WriterPage
                  profile={profile}
                  onRenameProfile={(name) => {
                    try {
                      setProfile(saveProfile(name));
                    } catch {
                      alert('نام ذخیره نشد');
                    }
                  }}
                  onResetAccount={() => {
                    setProfile(null);
                    navigate('/');
                  }}
                />
              ) : (
                <LandingPage existingName={null} onEnter={handleEnter} />
              )}
            </PageStage>
          }
        />
        <Route
          path="/welcome"
          element={
            <PageStage>
              <LandingPage existingName={profile?.name || null} onEnter={handleEnter} />
            </PageStage>
          }
        />
        {Object.entries(pages).map(([path, [title, ...paragraphs]]) => (
          <Route
            key={path}
            path={'/' + path}
            element={
              <PageStage>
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
              </PageStage>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <PageStage>
              <main className="p-10">
                این صفحه در دسترس نیست. <a href="/">هیس‌کلاب</a>
              </main>
            </PageStage>
          }
        />
      </Routes>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Boundary>
        <React.Suspense
          fallback={
            <div role="status" className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[var(--bg)] text-[var(--ink-muted)]">
              <div className="w-8 h-[2px] rounded-full bg-[var(--accent)] animate-pulse" />
              <span className="text-xs font-medium">در حال آماده‌سازی اتاق نوشتن…</span>
            </div>
          }
        >
          <AppRoutes />
        </React.Suspense>
      </Boundary>
    </BrowserRouter>
  );
}
