import { Arrow, type View } from "./ui";
import { local } from "./core";
import { names } from "./public-shared";
export function Header({ v }: { v: View }) {
  const link = (p: string, t: string, cls = "") => (
    <a key={p} className={cls} aria-current={p === v.path ? "page" : undefined} href={p}>
      {t}
      {cls === "btn" && <Arrow />}
    </a>
  );
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header>
        <div className="wrap bar">
          <a href="/" className="brand">
            <img src="/knit.webp" width="50" height="50" alt="E-Cell KNIT logo" aria-hidden="true" />
            E-Cell <span>KNIT</span>
          </a>
          {!v.path.startsWith("/admin") && (
            <>
              <button className="menu" type="button" aria-expanded="false" aria-controls="nav">
                Menu
              </button>
              <nav id="nav" aria-label="Main">
                {["/events", "/team", "/alumni", "/ideas"].map((p) => link(p, names[p]))}
                <details className="more">
                  <summary>More</summary>
                  <div>
                    {["/e-talks", "/startups", "/mentors", "/resources", "/blog", "/sponsors"].map((p) =>
                      link(p, names[p]),
                    )}
                    {v.student && link("/connect", "Co-founder finder")}
                  </div>
                </details>
                {v.student ? link("/dashboard", "Dashboard") : link("/signin", "Sign in")}
                {link("/recruitment", "Join the council", "btn")}
              </nav>
            </>
          )}
        </div>
      </header>
    </>
  );
}
const socialIcons = {
  Instagram: (
    <g fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="2" width="20" height="20" rx="6" />
      <circle cx="12" cy="12" r="4.6" />
      <circle cx="18" cy="6" r="1.3" stroke="none" fill="currentColor" />
    </g>
  ),
  LinkedIn: (
    <path
      fillRule="evenodd"
      d="M3 1.5h18A1.5 1.5 0 0 1 22.5 3v18a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 21V3A1.5 1.5 0 0 1 3 1.5ZM4.5 9h3.1v10.5H4.5ZM6.05 4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 1 0 0-3.6ZM10 9h3v1.45c.6-1.05 1.7-1.7 3.18-1.7 3 0 3.62 1.94 3.62 4.65v6.1h-3.15v-5.4c0-1.6-.25-2.55-1.63-2.55-1.48 0-1.87 1.08-1.87 2.55v5.4H10Z"
    />
  ),
  YouTube: (
    <path
      fillRule="evenodd"
      d="M12 4C9 4 4.5 4.1 3 4.6 1.2 5.2.65 6.8.65 12S1.2 18.8 3 19.4c1.5.5 6 .6 9 .6s7.5-.1 9-.6c1.8-.6 2.35-2.2 2.35-7.4S22.8 5.2 21 4.6C19.5 4.1 15 4 12 4ZM10 8.5l6 3.5-6 3.5Z"
    />
  ),
};

export function Footer({ v }: { v: View }) {
  const d = v.site.contact;

  return (
    <footer className="ec-footer">
      <div className="wrap">
        <div className="ec-grid">
          <div>
            <div className="brand">
              <img src="/knit.webp" alt="E-Cell KNIT logo" aria-hidden="true" width="44" height="44" />
              E-Cell <span>KNIT</span>
            </div>

            <div className="ec-address">
              Entrepreneurship Cell
              <br />
              Kamla Nehru Institute of Technology
              <br />
              Sultanpur, Uttar Pradesh
            </div>
          </div>

          <div>
            <strong>Community</strong>
            <a href="/events">Events</a>
            <a href="/e-talks">E-Talks</a>
            <a href="/team">Team</a>
            <a href="/alumni">Alumni</a>
            <a href="/recruitment">Join the council</a>
          </div>

          <div>
            <strong>For founders</strong>
            <a href="/startups">Startups</a>
            <a href="/mentors">Find a mentor</a>
            <a href="/resources">Resources</a>
            <a href="/blog">Founder stories</a>
            <a href="/ideas">Idea Notebook</a>
          </div>

          <div>
            <strong>Connect</strong>

            {d.email && <a href={"mailto:" + d.email}>{d.email}</a>}

            <a href="/sponsors">Partners</a>
            <a href="https://www.knit.ac.in/">
              KNIT website <Arrow />
            </a>

            {(d.instagram || d.linkedin || d.youtube) && (
              <div className="ec-social">
                {(["Instagram", "LinkedIn", "YouTube"] as const).map((name) => {
                  const url = d[name.toLowerCase()];
                  return url ? (
                    <a key={name} href={url} title={name}>
                      <span className="ec-social-label">{name}</span>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                        {socialIcons[name]}
                      </svg>
                    </a>
                  ) : null;
                })}
              </div>
            )}
          </div>
        </div>

        <div className="ec-base">
          <div>© {local().slice(0, 4)} E-Cell KNIT</div>
          <a href="/privacy">Privacy notice</a>
          <a href="#top">
            Back to top
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M9 15V3m-5 5 5-5 5 5" stroke="currentColor" strokeWidth="1.7" />
            </svg>
          </a>
        </div>
      </div>
    </footer>
  );
}
