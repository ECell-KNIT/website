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
          </div>

          <div>
            <strong>Connect</strong>

            {d.email && <a href={"mailto:" + d.email}>{d.email}</a>}

            {["Instagram", "LinkedIn", "YouTube"].map((name) => {
              const url = d[name.toLowerCase()];

              return url ? (
                <a key={name} href={url}>
                  {name} <Arrow />
                </a>
              ) : null;
            })}

            <a href="/sponsors">Partners</a>

            <a href="https://www.knit.ac.in/">
              KNIT website <Arrow />
            </a>
          </div>
        </div>

        <div className="ec-base">
          <div>© {local().slice(0, 4)} E-Cell KNIT</div>
          <a href="/privacy">Privacy notice</a>
          <a href="#top">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}
