import type { DocumentStats } from "./statsUtils";

interface TeiStatsModalProps {
  stats: DocumentStats;
  onClose: () => void;
}

export function TeiStatsModal({ stats, onClose }: TeiStatsModalProps) {
  const maxTagCount = stats.tagCounts[0]?.count ?? 1;

  return (
    <div
      className="tei-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="tei-modal tei-stats-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Document & Tag Statistics"
      >
        <div className="tei-modal-header">
          <h2 className="tei-modal-title">Document &amp; Tag Statistics</h2>
          <button
            type="button"
            className="tei-outline-close"
            onClick={onClose}
            aria-label="Close statistics"
          >
            ×
          </button>
        </div>

        <div className="tei-modal-body">
          <div className="tei-stats-kpi-grid">
            <div className="tei-stats-kpi">
              <span className="tei-stats-kpi-val">
                {stats.words.toLocaleString()}
              </span>
              <span className="tei-stats-kpi-label">Words</span>
            </div>
            <div className="tei-stats-kpi">
              <span className="tei-stats-kpi-val">
                {stats.charsWithSpaces.toLocaleString()}
              </span>
              <span className="tei-stats-kpi-label">Characters</span>
            </div>
            <div className="tei-stats-kpi">
              <span className="tei-stats-kpi-val">
                {stats.charsWithoutSpaces.toLocaleString()}
              </span>
              <span className="tei-stats-kpi-label">Chars (no spaces)</span>
            </div>
            <div className="tei-stats-kpi">
              <span className="tei-stats-kpi-val">
                {stats.readingMinutes > 0 ? `~${stats.readingMinutes} min` : "0 min"}
              </span>
              <span className="tei-stats-kpi-label">Est. reading time</span>
            </div>
            <div className="tei-stats-kpi">
              <span className="tei-stats-kpi-val">
                {stats.totalAnnotations.toLocaleString()}
              </span>
              <span className="tei-stats-kpi-label">Inline &amp; milestone tags</span>
            </div>
            <div className="tei-stats-kpi">
              <span className="tei-stats-kpi-val">
                {stats.referencedAuthorities}/{stats.totalAuthorities}
              </span>
              <span className="tei-stats-kpi-label">Entities referenced</span>
            </div>
          </div>

          <div className="tei-stats-columns">
            <div className="tei-header-card">
              <div className="tei-header-card-heading">Document Structure</div>
              <dl className="tei-stats-dl">
                <div>
                  <dt><code>&lt;div&gt;</code> Sections</dt>
                  <dd>{stats.sections}</dd>
                </div>
                <div>
                  <dt><code>&lt;head&gt;</code> Headings</dt>
                  <dd>{stats.headings}</dd>
                </div>
                <div>
                  <dt><code>&lt;p&gt;</code> Paragraphs</dt>
                  <dd>{stats.paragraphs}</dd>
                </div>
                <div>
                  <dt><code>&lt;quote&gt;</code> Block quotes</dt>
                  <dd>{stats.blockQuotes}</dd>
                </div>
                <div>
                  <dt><code>&lt;lg&gt;</code> Verse line groups</dt>
                  <dd>{stats.lineGroups}</dd>
                </div>
                <div>
                  <dt><code>&lt;list&gt;</code> Lists</dt>
                  <dd>{stats.lists}</dd>
                </div>
                <div>
                  <dt><code>&lt;table&gt;</code> Tables</dt>
                  <dd>{stats.tables}</dd>
                </div>
                <div>
                  <dt><code>&lt;sp&gt;</code> Dramatic speeches</dt>
                  <dd>{stats.speeches}</dd>
                </div>
                <div>
                  <dt><code>&lt;pb/&gt;</code> Page breaks</dt>
                  <dd>{stats.pageBreaks}</dd>
                </div>
              </dl>
            </div>

            <div className="tei-header-card">
              <div className="tei-header-card-heading">TEI Tag Breakdown</div>
              {stats.tagCounts.length === 0 ? (
                <p className="tei-inspector-hint">
                  No inline annotations or milestones encoded yet.
                </p>
              ) : (
                <ul className="tei-stats-tag-list">
                  {stats.tagCounts.map((item) => {
                    const pct = Math.max(
                      6,
                      Math.round((item.count / maxTagCount) * 100)
                    );
                    return (
                      <li key={item.name} className="tei-stats-tag-row">
                        <span
                          className="tei-stats-tag-name"
                          style={{ borderLeftColor: item.accentColor }}
                        >
                          &lt;{item.label}&gt;
                        </span>
                        <span className="tei-stats-bar-track" aria-hidden="true">
                          <span
                            className="tei-stats-bar-fill"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: item.accentColor,
                            }}
                          />
                        </span>
                        <span className="tei-stats-tag-count">{item.count}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
