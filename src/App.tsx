import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';
import { WriterPage } from './pages/WriterPage';
import { SharedNotePage } from './pages/SharedNotePage';
import { loadProfile, saveProfile } from './lib/storage';
import type { LocalProfile } from './types';

function AppRoutes() {
  const [profile, setProfile] = useState<LocalProfile | null>(() => loadProfile());
  const navigate = useNavigate();

  const handleEnter = (name: string) => {
    const saved = saveProfile(name);
    setProfile(saved);
    navigate('/');
  };

  return (
    <Routes>
      <Route
        path="/"
        element={
          profile ? (
            <WriterPage
              profile={profile}
              onRenameProfile={(name) => setProfile(saveProfile(name))}
              onResetAccount={() => {
                setProfile(null);
                navigate('/');
              }}
            />
          ) : (
            <LandingPage existingName={null} onEnter={handleEnter} />
          )
        }
      />
      <Route
        path="/welcome"
        element={<LandingPage existingName={profile?.name || null} onEnter={handleEnter} />}
      />
      <Route path="/p/:slug" element={<SharedNotePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
