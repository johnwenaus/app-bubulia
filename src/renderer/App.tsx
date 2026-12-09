import { useState } from 'react';
import type { IMessageReadResult } from '../shared/contracts/app-api';
import { CalendarPage } from './features/calendar/CalendarPage';
import { MessagesPage } from './features/messages/MessagesPage';
import { OverviewPage } from './features/overview/OverviewPage';
import { SearchPage } from './features/search/SearchPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { Sidebar } from './layout/Sidebar';
import type { AppSection } from './navigation';
import { APP_SECTIONS } from './navigation';

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('overview');
  const [demoMode, setDemoMode] = useState(false);
  const [messageResult, setMessageResult] =
    useState<IMessageReadResult | null>(null);
  const currentSection = APP_SECTIONS.find(
    (section) => section.id === activeSection,
  );

  return (
    <div className="app-shell">
      <Sidebar
        activeSection={activeSection}
        onSectionChange={setActiveSection}
      />
      <main
        className={`main-content${activeSection === 'search' ? ' search-layout' : ''}`}
      >
        <header className="page-header">
          <div>
            <p className="eyebrow">PERSONAL ASSISTANT</p>
            <h1>{currentSection?.label ?? 'Overview'}</h1>
          </div>
          <div className="page-header-actions">
            {import.meta.env.DEV && (
              <button
                className={`demo-mode-toggle${demoMode ? ' active' : ''}`}
                type="button"
                aria-pressed={demoMode}
                onClick={() => {
                  setDemoMode((current) => !current);
                  setMessageResult(null);
                }}
              >
                {demoMode ? 'Demo data on' : 'Use demo data'}
              </button>
            )}
            <div className="privacy-chip">
              <span className="privacy-dot" />
              {demoMode ? 'Synthetic demo' : 'Local-first'}
            </div>
          </div>
        </header>
        <section className="page-body">
          {activeSection === 'overview' && (
            <OverviewPage onOpenMessages={() => setActiveSection('messages')} />
          )}
          {activeSection === 'messages' && (
            <MessagesPage
              demoMode={demoMode}
              result={messageResult}
              onResultChange={setMessageResult}
            />
          )}
          {activeSection === 'calendar' && <CalendarPage />}
          <div className="search-view" hidden={activeSection !== 'search'}>
            <SearchPage demoMode={demoMode} />
          </div>
          {activeSection === 'settings' && <SettingsPage />}
        </section>
      </main>
    </div>
  );
}
