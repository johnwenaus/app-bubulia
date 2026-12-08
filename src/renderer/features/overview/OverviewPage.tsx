import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

interface OverviewPageProps {
  onOpenMessages: () => void;
}

export function OverviewPage({ onOpenMessages }: OverviewPageProps) {
  const [version, setVersion] = useState('Loading');
  const [versionError, setVersionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void window.appBubulia
      .getAppVersion()
      .then((appVersion) => {
        if (active) {
          setVersion(appVersion);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setVersionError(
            error instanceof Error ? error.message : 'Unable to load version.',
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">YOUR FAMILY, IN SYNC</p>
          <h2>A calmer way to keep up.</h2>
          <p>
            Bubulia will help turn family messages into clear plans, while
            keeping your information on your Mac.
          </p>
          <Button className="mt-5" onClick={onOpenMessages} size="lg">
            Set up Messages
          </Button>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <span className="art-orbit orbit-one" />
          <span className="art-orbit orbit-two" />
          <span className="art-center">B</span>
        </div>
      </section>

      <div className="section-heading">
        <div>
          <p className="eyebrow">GETTING STARTED</p>
          <h2>Your assistant setup</h2>
        </div>
        <span className="version-label">
          {versionError ? 'Version unavailable' : `Version ${version}`}
        </span>
      </div>

      <div className="setup-grid">
        <article className="setup-card">
          <div className="card-icon message-icon">1</div>
          <div>
            <span className="card-status">UP NEXT</span>
            <h3>Connect Messages</h3>
            <p>Choose how Bubulia can read family conversations.</p>
          </div>
          <span className="card-arrow" aria-hidden="true">→</span>
        </article>
        <article className="setup-card">
          <div className="card-icon calendar-icon">2</div>
          <div>
            <span className="card-status muted">COMING NEXT</span>
            <h3>Choose a calendar</h3>
            <p>Review and approve schedule updates before they are saved.</p>
          </div>
          <span className="card-arrow" aria-hidden="true">→</span>
        </article>
      </div>

      <div className="notice" role={versionError ? 'alert' : 'status'}>
        <span className="notice-mark">i</span>
        <p>
          {versionError ??
            'This is the app foundation. Messages and calendar integrations are not connected yet.'}
        </p>
      </div>
    </>
  );
}
