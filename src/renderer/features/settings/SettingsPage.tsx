import { useEffect, useState, type FormEvent } from 'react';
import type { IClaudeApiKeyStatus } from '../../../shared/contracts/app-api';

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Unable to update the Claude API key.';
}

export function SettingsPage() {
  const [status, setStatus] = useState<IClaudeApiKeyStatus | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void window.appBubulia
      .getClaudeApiKeyStatus()
      .then((nextStatus) => {
        if (active) {
          setStatus(nextStatus);
        }
      })
      .catch((statusError: unknown) => {
        if (active) {
          setError(getErrorMessage(statusError));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function saveApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || apiKey.trim().length === 0) {
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await window.appBubulia.saveClaudeApiKey(apiKey);
      setApiKey('');
      setStatus((current) =>
        current ? { ...current, configured: true } : current,
      );
      setNotice('Claude API key saved securely on this Mac.');
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  async function deleteApiKey() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await window.appBubulia.deleteClaudeApiKey();
      setStatus((current) =>
        current ? { ...current, configured: false } : current,
      );
      setNotice('Claude API key removed.');
    } catch (deleteError) {
      setError(getErrorMessage(deleteError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="settings-page">
      <p className="eyebrow">APP SETTINGS</p>
      <div className="settings-header">
        <h2>Claude API</h2>
        <p>
          Add an API key for message search answers. The key is encrypted by
          macOS secure storage and is never shown again after saving.
        </p>
      </div>

      <div className="settings-card">
        <div className="settings-card-heading">
          <div>
            <h3>API key</h3>
            <p>
              {loading
                ? 'Checking secure storage…'
                : status?.configured
                  ? 'A key is saved on this Mac.'
                  : 'No key is saved yet.'}
            </p>
          </div>
          <span
            className={`settings-status${status?.configured ? ' configured' : ''}`}
            role="status"
          >
            {status?.configured ? 'SAVED' : 'NOT SET'}
          </span>
        </div>

        {status && !status.encryptionAvailable && (
          <p className="settings-warning" role="alert">
            Secure storage is unavailable. A key cannot be saved on this
            device.
          </p>
        )}

        <form className="settings-form" onSubmit={saveApiKey}>
          <label htmlFor="claude-api-key">Claude API key</label>
          <input
            id="claude-api-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="Paste your Claude API key"
            autoComplete="new-password"
            spellCheck={false}
            maxLength={4_096}
            disabled={
              loading || saving || status?.encryptionAvailable !== true
            }
          />
          <p className="settings-help">
            Saving replaces the existing key. When you send a message-search
            prompt with matching evidence, the prompt and relevant chat context
            are sent to Claude along with matching excerpts.
          </p>
          <div className="settings-actions">
            {status?.configured && (
              <button
                className="settings-remove-button"
                type="button"
                onClick={() => void deleteApiKey()}
                disabled={loading || saving}
              >
                Remove key
              </button>
            )}
            <button
              className="messages-read-button"
              type="submit"
              disabled={
                loading ||
                saving ||
                status?.encryptionAvailable !== true ||
                apiKey.trim().length === 0
              }
            >
              {saving ? 'Saving…' : 'Save API key'}
            </button>
          </div>
        </form>

        {error && (
          <div className="message-result-error" role="alert">
            <strong>Could not update API key</strong>
            <p>{error}</p>
          </div>
        )}
        {notice && (
          <p className="settings-notice" role="status">
            {notice}
          </p>
        )}
      </div>
    </section>
  );
}
