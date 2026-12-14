// A car added in the workbench (ADR-0015): when it was added, the sources its figures come from (pending review), its car
// card to download, and removing it. Removal archives it: the audit log and its sources stay.
import { useState } from "react";
import { Button, ConfirmDialog, ErrorState, Icon, Panel, SourceBadge, useToast } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { api } from "../../services/api";
import { invalidate, useQuery } from "../../services/query";
import type { CarRow } from "../../services/types";
import s from "./cars.module.css";

export function addedOn(at: string | undefined | null): string {
  if (!at) return "";
  const d = new Date(`${at.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? at : d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

export function AddedCarPanel({ car, onRemoved }: { car: CarRow; onRemoved: () => void }) {
  const wb = useWorkbench();
  const toast = useToast();
  const exp = useQuery(`cars:card:${car.id}`, (sig) => api.vehicleCard(car.id, sig));
  const [confirm, setConfirm] = useState(false);
  const [state, setState] = useState<{ pending: boolean; error: Error | null }>({ pending: false, error: null });
  const open = (id: string) => wb.openDrill({ kind: "source", id });

  const remove = async () => {
    setState({ pending: true, error: null });
    try {
      await api.archiveVehicle(car.id);
      setConfirm(false);
      invalidate("cars:");
      toast(`Removed ${car.name}`);
      onRemoved();
    } catch (e) {
      setConfirm(false);
      setState({ pending: false, error: e as Error });
    }
  };

  const card = exp.data?.card;
  return (
    <Panel title="Added in the workbench" subtitle={`${car.name}${car.variant ? ` ${car.variant}` : ""}, added on ${addedOn(car.added?.at)}. It is not part of the team's curated list.`}
      testId="added-car"
      actions={<>
        {card && (
          <Button variant="secondary" size="sm" href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(card, null, 2))}`}
            download={`car-card-${car.id}.json`} testId="download-car-card"><Icon name="download" size={14} />Download car card</Button>
        )}
        <Button variant="secondary" size="sm" onClick={() => setConfirm(true)} disabled={wb.readOnly} testId="remove-car"
          title={wb.readOnly ? "This deployment is a read-only demo" : undefined}>Remove this car</Button>
      </>}>
      <ul className={s.list}>
        {exp.data && exp.data.sources.length > 0 && (
          <li>Its figures come from {exp.data.sources.length === 1 ? "a new source" : `${exp.data.sources.length} new sources`}, stored as Pending approval until someone reviews them:{" "}
            <span className={s.chips}>{exp.data.sources.map((x) => <SourceBadge key={x.source_id} id={x.source_id} title={x.title} onOpen={open} user />)}</span></li>
        )}
        <li>The downloaded card adds the car again on any workbench. {exp.data?.promotion}</li>
      </ul>
      {exp.error && <ErrorState error={exp.error} compact title="The car card did not load" onRetry={exp.refetch} />}
      {state.error && <ErrorState error={state.error} compact title="The car was not removed" />}
      <ConfirmDialog open={confirm} title={`Remove the ${car.name}?`} confirmLabel="Remove car" tone="danger" pending={state.pending}
        onConfirm={remove} onCancel={() => setConfirm(false)}>
        <p>It leaves every view of the comparison. Its sources stay in the register and the audit log keeps the record, so you can add it again from its car card.</p>
      </ConfirmDialog>
    </Panel>
  );
}
