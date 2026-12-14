import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import { FormPage } from './pages/FormPage';
import { HomePage } from './pages/HomePage';
import { PreviewPage } from './pages/PreviewPage';

import { useTheme } from './lib/themeStore';

function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white dark:bg-black px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-[#166534] dark:text-[#A3E635] font-display">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-gray-900 dark:text-white">Page not found</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-white/75">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-[#166534] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#15803d]"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { theme } = useTheme();
  return (
    <BrowserRouter>
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/form" element={<FormPage />} />
          <Route path="/preview" element={<PreviewPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <PwaInstallPrompt />
      <OfflineIndicator />
      <Toaster
        theme={theme}
        position="top-center"
        richColors
        closeButton
        toastOptions={{ style: { fontFamily: "'DM Sans', sans-serif" } }}
      />
    </BrowserRouter>
  );
}
