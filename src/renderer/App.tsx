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
      <main className="main-content">
        <header className="page-header">
          <div>
            <p className="eyebrow">PERSONAL ASSISTANT</p>
            <h1>{currentSection?.label ?? 'Overview'}</h1>
          </div>
          <div className="privacy-chip">
            <span className="privacy-dot" />
            Local-first
          </div>
        </header>
        <section className="page-body">
          {activeSection === 'overview' && (
            <OverviewPage onOpenMessages={() => setActiveSection('messages')} />
          )}
          {activeSection === 'messages' && (
            <MessagesPage
              result={messageResult}
              onResultChange={setMessageResult}
            />
          )}
          {activeSection === 'calendar' && <CalendarPage />}
          {activeSection === 'search' && <SearchPage />}
          {activeSection === 'settings' && <SettingsPage />}
        </section>
      </main>
    </div>
  );
}
