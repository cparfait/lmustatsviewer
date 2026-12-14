import * as React from "react";
import { ChevronUp, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Bas de l'en-tête de l'app (barre collante), ou 0. */
function appHeaderBottom(): number {
  const h = document.querySelector("header.sticky");
  return h ? Math.max(0, h.getBoundingClientRect().bottom) : 0;
}

/** Un parent défile lui-même verticalement : l'en-tête collant de la page n'a plus de sens. */
function hasScrollingAncestor(el: HTMLElement): boolean {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight + 1) return true;
  }
  return false;
}

/**
 * Noms de colonnes gardés en vue quand on fait défiler un long tableau (pilote design
 * 2026-12-13). `position: sticky` ne marche pas ici (le cadre défile en largeur), donc
 * l'en-tête est décalé au défilement de la page, sous la barre de l'app.
 */
function useFloatingHead(table: React.RefObject<HTMLTableElement | null>) {
  React.useEffect(() => {
    const el = table.current;
    if (!el) return;
    let frame = 0;
    let nested = hasScrollingAncestor(el);
    const update = () => {
      frame = 0;
      const head = el.tHead;
      if (!head) return;
      if (nested) {
        head.style.transform = "";
        return;
      }
      const rect = el.getBoundingClientRect();
      const hh = head.offsetHeight;
      const shift = Math.min(Math.max(appHeaderBottom() - rect.top, 0), Math.max(rect.height - hh * 2, 0));
      head.style.transform = shift > 0 ? `translateY(${shift}px)` : "";
      head.toggleAttribute("data-floating", shift > 0);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      nested = hasScrollingAncestor(el);
      schedule();
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize);
    schedule();
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [table]);
}

const Table = React.forwardRef<HTMLTableElement, React.HTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => {
    const inner = React.useRef<HTMLTableElement | null>(null);
    useFloatingHead(inner);
    const setRef = (node: HTMLTableElement | null) => {
      inner.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    };
    return (
      <div className="relative w-full overflow-auto">
        <table ref={setRef} className={cn("w-full caption-bottom text-sm tabular-nums", className)} {...props} />
      </div>
    );
  }
);
Table.displayName = "Table";

const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(
  ({ className, ...props }, ref) => (
    <thead
      ref={ref}
      className={cn(
        "relative z-[1] bg-card [&_tr]:border-b [&_tr]:bg-muted/70 [&_tr]:border-border data-[floating]:shadow-[0_1px_0_var(--color-border)]",
        className
      )}
      {...props}
    />
  )
);
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => (
    <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props} />
  )
);
TableBody.displayName = "TableBody";

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn(
        "border-b border-border/70 transition-colors hover:bg-accent/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
);
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<HTMLTableCellElement, React.ThHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <th
      ref={ref}
      className={cn(
        "h-auto py-1.5 px-2 text-center align-middle text-micro font-semibold uppercase tracking-wide text-muted-foreground",
        className
      )}
      {...props}
    />
  )
);
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<HTMLTableCellElement, React.TdHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <td ref={ref} className={cn("p-3 align-middle", className)} {...props} />
  )
);
TableCell.displayName = "TableCell";

/**
 * En-tête de colonne **triable** : `TableHead` cliquable avec chevrons de tri.
 * Générique sur le type de clé de tri (`T`). Partagé par tous les tableaux triables
 * (ex. Sessions) pour éviter la duplication.
 *
 * Rappels d'intégration (les primitives rendent un vrai `<table>`) :
 *  - `<colgroup>`/`<col>` natifs fonctionnent dans `<Table>` (largeurs fixes) ;
 *  - `table-fixed` / `min-w-*` → via `className` sur `<Table>` ;
 *  - en-tête collant → `className` sur `<TableHeader>`.
 */
function SortHeader<T extends string>({
  col,
  label,
  sortBy,
  sortDir,
  onSort,
  className,
}: {
  col: T;
  label: React.ReactNode;
  sortBy: T;
  sortDir: "asc" | "desc";
  onSort: (k: T) => void;
  className?: string;
}) {
  return (
    <TableHead
      className={cn(
        "h-auto py-1 text-micro cursor-pointer select-none hover:text-foreground whitespace-nowrap",
        className
      )}
      onClick={() => onSort(col)}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        {col === sortBy ? (
          sortDir === "asc" ? (
            <ChevronUp className="h-3 w-3 text-primary ml-0.5" />
          ) : (
            <ChevronDown className="h-3 w-3 text-primary ml-0.5" />
          )
        ) : (
          <ChevronDown className="h-3 w-3 opacity-20 ml-0.5" />
        )}
      </span>
    </TableHead>
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
  SortHeader,
};
