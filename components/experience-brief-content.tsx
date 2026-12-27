"use client";

import { ArrowIcon, DownloadIcon } from "./icons";
import { OwnerMark } from "./app-icons";
import { WindowTitle } from "./application-frame";
import { SiteShowcase } from "./site-showcase";
import { useSound } from "./sound-provider";
import { credentials, experience, systemScope, type RoleDetail } from "../lib/content";
import { portfolioIdentity } from "../lib/portfolio-identity";

function DetailText({ detail }: { detail: RoleDetail }) {
  if (typeof detail === "string") return detail;
  const { href, label } = detail.link;
  const [before, after] = detail.text.split(label, 2);
  return <>{before}<a href={href} rel="noopener noreferrer" target="_blank">{label}<span className="sr-only">, opens in a new tab</span></a>{after}</>;
}

const detailRow = (detail: RoleDetail) => <li key={typeof detail === "string" ? detail : detail.text}><DetailText detail={detail} /></li>;

export function ExperienceBriefContent({
  onOpenContact,
}: {
  onOpenContact: () => void;
}) {
  const { play } = useSound();
  return (
    <article className="brief-page experience-brief-content">
      <div className="desk">
      <aside className="desk-side" aria-label="Experience actions">
        <OwnerMark className="who-mark" />
        <a className="blue-key" href={portfolioIdentity.cv} download onClick={() => play("ui.download")}>Download CV <DownloadIcon /></a>
        <a className="quiet-link" href={portfolioIdentity.github} target="_blank" rel="noopener noreferrer">GitHub<span className="sr-only">, opens in a new tab</span></a>
        <button className="quiet-link" onClick={onOpenContact} type="button">Contact</button>
      </aside>
      <div className="sheet">
      <header className="who">
        <WindowTitle className="t-title" id="experience-brief-title">{portfolioIdentity.name}</WindowTitle>
        <p className="t-lead">{portfolioIdentity.role}. {portfolioIdentity.focus}.</p>
        <p className="t-note">{portfolioIdentity.location}</p>
      </header>

      <section className="roles" aria-labelledby="experience-heading">
        <h2 className="sr-only" id="experience-heading">Role history</h2>
        {experience.map((item, index) => (
          <article className="role" data-now={index === 0 ? "true" : undefined} key={item.company}>
            <p className="t-note">{item.period}</p>
            <div>
              <h3 className={index === 0 ? "t-heading" : "t-name"}>{item.company}</h3>
              <p className="t-text role-title">{item.role}</p>
              <p className={index === 0 ? "t-lead" : "t-text"}>{item.scope}</p>
              {item.details ? (
                <>
                  <ul className="t-text">{item.details.slice(0, 3).map(detailRow)}</ul>
                  {item.details.length > 3 ? (
                    <details className="more"><summary>{item.details.length - 3} more</summary><ul className="t-text">{item.details.slice(3).map(detailRow)}</ul></details>
                  ) : null}
                </>
              ) : null}
              {item.site ? (
                <div className="experience-glimpse">
                  <SiteShowcase compact showcase={item.site} />
                  <a className="experience-glimpse-link" href={item.site.href} rel="noopener noreferrer" target="_blank">
                    Visit {item.site.label} <ArrowIcon /><span className="sr-only">, opens in a new tab</span>
                  </a>
                </div>
              ) : null}
            </div>
          </article>
        ))}
      </section>

      <section className="experience-brief-section credentials-section" aria-labelledby="credentials-heading">
        <header className="experience-brief-section-heading">
          <h2 id="credentials-heading">Education, certification and languages</h2>
        </header>
        <ul className="credentials-list">
          {credentials.map((credential) => <li key={credential}>{credential}</li>)}
        </ul>
      </section>

      <section className="experience-brief-section brief-scope-section" aria-labelledby="system-scope-heading">
        <header className="experience-brief-section-heading">
          <h2 id="system-scope-heading">System scope</h2>
        </header>
        <div className="scope-map">
          {systemScope.map((item) => (
            <div className="scope-row" key={item.label}>
              <strong>{item.label}</strong>
              <p>{item.value}</p>
            </div>
          ))}
        </div>
      </section>

      </div>
      </div>
    </article>
  );
}
