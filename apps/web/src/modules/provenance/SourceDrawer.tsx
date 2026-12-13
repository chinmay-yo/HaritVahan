// Source evidence drawer: full register metadata, values used with locators, licence limits, and where the source is used.
import { DetailDrawer, DrawerSection, ErrorState, KeyValue, Notice, Skeleton, StatusLabel } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { navigate } from "../../app/router";
import { api } from "../../services/api";
import { useQuery } from "../../services/query";
import { humanise } from "../../lib/format";
import s from "./provenance.module.css";

export function SourceDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const wb = useWorkbench();
  const q = useQuery(`source:${id}`, (sig) => api.source(id, sig));
  const src = q.data;
  return (
    <DetailDrawer open kind={`Source ${id}`} title={src?.title ?? id} subtitle={src ? `${src.publisher}${src.year ? `, ${src.year}` : ""}` : undefined} onClose={onClose} wide testId="source-drawer">
      {q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : !src ? <Skeleton lines={10} /> : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <StatusLabel status={src.status === "ACTIVE" ? "OK" : src.status} label={humanise(src.status)} />
            <StatusLabel status={src.redistribution_allowed ? "PASS" : "WARN"} label={src.redistribution_allowed ? "Redistribution allowed" : "Cite only: not redistributed"} />
            {src.origin === "USER" && <StatusLabel status="OPEN" label="User-added source" />}
          </div>
          {src.status === "PENDING_APPROVAL" && <Notice tone="warn">Pending approval. A public URL is not proof of API access or redistribution rights.</Notice>}
          <DrawerSection title="Register metadata">
            <KeyValue items={[
              ["Authors", src.authors], ["Source type", humanise(src.source_type)], ["Access method", humanise(src.access_method)],
              ["Link", src.url ? <a key="u" href={src.url} target="_blank" rel="noopener noreferrer">{src.url}</a> : null],
              ["DOI", src.doi], ["Version", src.version], ["Publication date", src.publication_date], ["Observation period", src.observation_period],
              ["Retrieved", src.retrieved_at], ["Geography", src.geography], ["Technology", src.technology], ["Units", src.units],
              ["Licence", src.licence], ["Allowed use", src.allowed_use], ["Attribution", src.attribution],
              ["Reliability", src.reliability_note], ["Raw artifact", src.raw_artifact_ref], ["Checksum", src.checksum],
            ]} />
          </DrawerSection>
          <DrawerSection title={`Values used (${src.values_used.length})`} testId="source-values">
            {src.values_used.length === 0 ? <p className="muted">No numeric values are taken from this source.</p> : (
              <table className={s.values}>
                <caption className="sr-only">Values used from this source</caption>
                <thead><tr><th scope="col">Key</th><th scope="col">Value</th><th scope="col">Unit</th><th scope="col">Where in the source</th></tr></thead>
                <tbody>{src.values_used.map((v) => <tr key={v.key}><td>{v.key}</td><td>{String(v.value)}</td><td>{v.unit}</td><td>{v.locator}</td></tr>)}</tbody>
              </table>
            )}
          </DrawerSection>
          {(src.known_gaps || src.limitations) && (
            <DrawerSection title="Gaps and limitations">
              {src.known_gaps && <p style={{ margin: "0 0 6px" }}>{src.known_gaps}</p>}
              {src.limitations && <p style={{ margin: 0 }}>{src.limitations}</p>}
            </DrawerSection>
          )}
          <DrawerSection title={`Used by (${src.usage?.length ?? 0} exchanges${src.factors?.length ? `, ${src.factors.length} factors` : ""})`} testId="source-usage">
            {(src.usage ?? []).length === 0 && !(src.factors ?? []).length ? <p className="muted">Not referenced by any exchange or factor.</p> : (
              <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4, fontSize: 13 }}>
                {(src.usage ?? []).map((u) => (
                  <li key={`${u.study_id}:${u.exchange_id}`}>
                    <button type="button" className="hv-link" onClick={() => {
                      if (u.study_id === wb.studyId) wb.openDrill({ kind: "exchange", id: u.exchange_id });
                      else navigate("inventory", { study: u.study_id, scenario: null, drill: `exchange:${u.exchange_id}` });
                    }}>{u.exchange_id}</button>{" "}{u.flow_name} <span className="muted">({u.study_title})</span>
                  </li>
                ))}
                {(src.factors ?? []).map((f) => <li key={f}>Emission factor {f}</li>)}
              </ul>
            )}
          </DrawerSection>
        </>
      )}
    </DetailDrawer>
  );
}
