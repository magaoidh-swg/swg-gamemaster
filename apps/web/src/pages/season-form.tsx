// "Write a season" in the Writers' room (issue #191, slice 7): a theme, the months and how many arcs. The
// arc job drafts them, linked one after the other; a person approves and arms them afterwards. The form is a
// dialog the Writers' room opens from its starter and from the composer's choice of what is made (#483).
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SEASON_ARCS, seasonMessage, seasonProblem } from "@/lib/season";

const nextMonth = (): string => {
  const d = new Date();
  const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`;
};

export function SeasonForm({ open, onOpenChange, onSend }: { open: boolean; onOpenChange: (open: boolean) => void; onSend: (text: string) => void }) {
  const form = useId();
  const [theme, setTheme] = useState("");
  const [from, setFrom] = useState(nextMonth);
  const [to, setTo] = useState(nextMonth);
  const [arcs, setArcs] = useState(3);
  const send = () => {
    const season = { theme, from, to, arcs };
    const problem = seasonProblem(season);
    if (problem) {
      toast.error(problem);
      return;
    }
    onSend(seasonMessage(season));
    onOpenChange(false);
    setTheme("");
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Write a season</DialogTitle>
          <DialogDescription>
            Linked arcs over a few months, drafted by the arc job from one theme. Each is a draft on the Server lore page: you approve them, and arm the first with its chain on the Roadmap page.
          </DialogDescription>
        </DialogHeader>
        <form
          id={form}
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label className="flex flex-col gap-1">
            What the season is about
            <Input value={theme} maxLength={300} placeholder="The smugglers of Tatooine are squeezed by the Empire" onChange={(e) => setTheme(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1">
              First month
              <Input type="month" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              Last month
              <Input type="month" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1">
              Arcs
              <Input type="number" min={SEASON_ARCS.min} max={SEASON_ARCS.max} value={arcs} onChange={(e) => setArcs(Number(e.target.value))} className="w-20" />
            </label>
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Not now
          </Button>
          <Button type="submit" form={form}>
            Draft the season
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
