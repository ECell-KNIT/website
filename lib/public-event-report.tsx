import { type EventReport, type StoredReport, type FlexibleReport, isFlexibleReport, reportStats, hasReportContent } from "./event-report";
import { Arrow } from "./ui";

function distinct<T>(items: T[]): T[] {
  return [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];
}

function Stats({ report, compact = false }: { report: EventReport; compact?: boolean }) {
  const stats = reportStats(report);
  if (!stats.length) return null;
  return (
    <dl className={"event-report-stats" + (compact ? " compact" : "")}>
      {stats.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EventReportPreview({ report, slug }: { report: StoredReport; slug: string }) {
  if (isFlexibleReport(report)) {
    const stats = report.sections.filter((section) => section.type === "stat" && section.body).slice(0, 4);
    return (
      <div className="event-report-preview">
        {!!stats.length && <dl className="event-report-stats compact">
          {stats.map((section, index) => <div key={JSON.stringify([section, index])}><dt>{section.title}</dt><dd>{section.body}</dd></div>)}
        </dl>}
        <a className="textlink" href={"/events/" + slug + "#event-highlights"}>Event highlights <Arrow /></a>
      </div>
    );
  }
  return (
    <div className="event-report-preview">
      {(report.format || report.category) && (
        <p className="event-report-type">
          {[report.format, report.category].filter(Boolean).join(" · ")}
        </p>
      )}
      <Stats report={report} compact />
      <a className="textlink" href={"/events/" + slug + "#event-highlights"}>
        Event highlights <Arrow />
      </a>
    </div>
  );
}

function BulletBlock({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <section className="event-report-block">
      <h3>{title}</h3>
      <ul className="event-report-bullets">
        {distinct(items).map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function PeopleBlock({ title, items }: { title: string; items?: EventReport["speakers"] }) {
  if (!items?.length) return null;
  return (
    <section className="event-report-block">
      <h3>{title}</h3>
      <ul className="event-report-people">
        {distinct(items).map(({ name, role }) => (
          <li key={JSON.stringify([name, role])}>
            <strong>{name}</strong>
            {role && <span>{role}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FlexibleDetail({ report }: { report: FlexibleReport }) {
  if (!hasReportContent(report)) return null;
  return (
    <section className="event-report" id="event-highlights" aria-labelledby="event-report-title">
      <div className="event-report-heading">
        <h2 id="event-report-title">Event highlights<span>.</span></h2>
      </div>
      <div className="event-report-grid flexible-report-grid">
        {report.sections.filter((section) => !!section.body).map((section, index) => (
          <section className={"event-report-block flexible-report-section" + (section.type === "stat" ? " flexible-report-stat" : "")} key={JSON.stringify([section, index])}>
            <h3>{section.title}</h3>
            {section.type === "list" ? (
              <ul className="event-report-bullets">
                {distinct(section.body.split("\n").map((line) => line.trim()).filter(Boolean)).map((line) => <li key={line}>{line}</li>)}
              </ul>
            ) : <p>{section.body}</p>}
          </section>
        ))}
      </div>
    </section>
  );
}

export function EventReportDetail({ report }: { report: StoredReport }) {
  if (isFlexibleReport(report)) return <FlexibleDetail report={report} />;
  const particulars = [
    { label: "Format", value: report.format },
    { label: "Category", value: report.category },
    { label: "Organisers & collaborators", value: report.organizers },
    { label: "Target participants", value: report.target },
  ].filter(({ value }) => !!value);
  const hasBlocks = [
    report.objectives,
    report.sessions,
    report.speakers,
    report.judges,
    report.evaluation,
    report.tools,
    report.highlights,
    report.outcomes,
    report.significance,
  ].some(Boolean);

  return (
    <section className="event-report" id="event-highlights" aria-labelledby="event-report-title">
      <div className="event-report-heading">
        <h2 id="event-report-title">
          Event highlights<span>.</span>
        </h2>
        {report.summary && <p>{report.summary}</p>}
      </div>
      <Stats report={report} />
      {!!particulars.length && (
        <dl className="event-report-particulars">
          {particulars.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {report.results && (
        <section className="event-report-results">
          <h3>Results & recognition</h3>
          <ol>
            {distinct(report.results).map(({ position, recipient }) => (
              <li key={JSON.stringify([position, recipient])}>
                <span>{position}</span>
                <strong>{recipient}</strong>
              </li>
            ))}
          </ol>
        </section>
      )}
      {hasBlocks && (
        <div className="event-report-grid">
          <BulletBlock title="Key highlights" items={report.highlights} />
          <BulletBlock title="Learning outcomes" items={report.outcomes} />
          <BulletBlock title="Event objectives" items={report.objectives} />
          <BulletBlock title="Sessions & proceedings" items={report.sessions} />
          <PeopleBlock title="Speakers & facilitators" items={report.speakers} />
          <PeopleBlock title="Judges & evaluation panel" items={report.judges} />
          {report.evaluation && (
            <section className="event-report-block">
              <h3>Evaluation & judging</h3>
              <p>{report.evaluation}</p>
            </section>
          )}
          {!!report.tools?.length && (
            <section className="event-report-block">
              <h3>Tools & topics explored</h3>
              <ul className="event-report-topics">
                {distinct(report.tools).map((tool) => (
                  <li key={tool}>{tool}</li>
                ))}
              </ul>
            </section>
          )}
          {report.significance && (
            <section className="event-report-block event-report-impact">
              <h3>Significance & impact</h3>
              <p>{report.significance}</p>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
