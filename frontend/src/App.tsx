import { Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AuthGate } from './components/auth/AuthGate';
import { HomePage } from './pages/HomePage';
import { ChatPage } from './pages/ChatPage';
import { HistoryPage } from './pages/HistoryPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { DocumentViewerPage } from './pages/DocumentViewerPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { SavedPage } from './pages/SavedPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <Routes>
      <Route path="login" element={<AuthGate initialMode="login" allowBack />} />
      <Route path="register" element={<AuthGate initialMode="register" allowBack />} />
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="chat/:conversationId" element={<ChatPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="documents/:documentId" element={<DocumentViewerPage />} />
        <Route path="knowledge" element={<KnowledgePage />} />
        <Route path="saved" element={<SavedPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
