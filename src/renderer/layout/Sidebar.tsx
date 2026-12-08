import { APP_SECTIONS } from '../navigation';
import type { AppSection } from '../navigation';

interface SidebarProps {
  activeSection: AppSection;
  onSectionChange: (section: AppSection) => void;
}

export function Sidebar({
  activeSection,
  onSectionChange,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">B</div>
        <div>
          <strong>App Bubulia</strong>
          <span>Family assistant</span>
        </div>
      </div>

      <nav className="navigation" aria-label="Main navigation">
        <p className="nav-label">WORKSPACE</p>
        {APP_SECTIONS.map((section) => (
          <button
            aria-current={activeSection === section.id ? 'page' : undefined}
            className={`nav-item${activeSection === section.id ? ' active' : ''}`}
            key={section.id}
            onClick={() => onSectionChange(section.id)}
            type="button"
          >
            <span className="nav-indicator" />
            {section.label}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="footer-dot" />
        Private by design
      </div>
    </aside>
  );
}
