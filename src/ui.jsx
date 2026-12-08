import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Menu as MenuIcon,
  Search,
  Plus,
  Mic,
  Home,
  Users,
  Gamepad2,
  Bell,
  Layers,
  Activity,
  Folder,
  Headphones,
  ListChecks,
  NotebookPen,
  BookOpen,
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  X,
  Star,
  Volume2,
  ArrowLeft,
  ArrowRight,
  Play,
  Pause,
  Shuffle,
  Settings,
  StickyNote,
  Maximize,
  Lightbulb,
  Bookmark,
  CalendarPlus,
  Share2,
  Copy,
  Trash2,
  Image as ImageIcon,
  Keyboard,
  ArrowLeftRight,
  GripVertical,
  Upload,
  Check,
  LockKeyhole,
  FileText,
  GraduationCap,
  Flame,
  Target,
  Clock,
  BookMarked,
  Pencil,
  Download,
  LayoutGrid,
  RotateCcw,
  Flag,
  Radio,
  User,
  AlignLeft,
  CircleHelp,
  Square,
  LocateFixed,
  Hash,
  PanelLeftClose,
  CheckCircle2,
  Camera,
  FolderPlus,
  Highlighter,
  MapPin,
  Moon,
  Sun,
  FolderInput,
  EyeOff,
  Eye,
  Printer,
  Library,
  LogIn,
} from "lucide-react";
import { go } from "./core.js";
// The AI mark: three blades around a triangle, forming a hexagon. Used for
// every AI feature in place of generic sparkles.
const AI_MARK =
  "M6.04 3.97L6.7 2.82L17.3 2.82L20.72 8.75L8.8 8.75ZM21.94 10.85L22.6 12L17.3 21.18L10.45 21.18L16.42 10.85ZM8.03 21.18L6.7 21.18L1.4 12L4.82 6.07L10.79 16.4Z";
export function AiMark({ size = 20, strokeWidth, className = "", ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="0.6"
      strokeLinejoin="round"
      className={"ai-mark " + className}
      {...props}
    >
      <path d={AI_MARK} />
    </svg>
  );
}
const icons = {
  menu: MenuIcon,
  search: Search,
  plus: Plus,
  mic: Mic,
  home: Home,
  groups: Users,
  games: Gamepad2,
  bell: Bell,
  cards: Layers,
  activity: Activity,
  folder: Folder,
  podcast: Headphones,
  test: ListChecks,
  guide: NotebookPen,
  book: BookOpen,
  right: ChevronRight,
  down: ChevronDown,
  more: MoreHorizontal,
  close: X,
  star: Star,
  volume: Volume2,
  prev: ArrowLeft,
  next: ArrowRight,
  play: Play,
  pause: Pause,
  shuffle: Shuffle,
  settings: Settings,
  full: Maximize,
  hint: Lightbulb,
  bookmark: Bookmark,
  calendar: CalendarPlus,
  share: Share2,
  copy: Copy,
  trash: Trash2,
  image: ImageIcon,
  keyboard: Keyboard,
  swap: ArrowLeftRight,
  grip: GripVertical,
  upload: Upload,
  check: Check,
  lock: LockKeyhole,
  spark: AiMark,
  file: FileText,
  school: GraduationCap,
  flame: Flame,
  target: Target,
  clock: Clock,
  bookmarked: BookMarked,
  edit: Pencil,
  download: Download,
  grid: LayoutGrid,
  reset: RotateCcw,
  flag: Flag,
  live: Radio,
  user: User,
  text: AlignLeft,
  help: CircleHelp,
  stop: Square,
  pin: MapPin,
  tag: Hash,
  collapse: PanelLeftClose,
  success: CheckCircle2,
  camera: Camera,
  newfolder: FolderPlus,
  highlight: Highlighter,
  moon: Moon,
  sun: Sun,
  move: FolderInput,
  hide: EyeOff,
  eye: Eye,
  note: StickyNote,
  print: Printer,
  library: Library,
  open: LogIn,
};
export function Icon({ name, size = 20, ...props }) {
  const Component = icons[name] || CircleHelp;
  return (
    <Component size={size} strokeWidth={1.85} aria-hidden="true" {...props} />
  );
}
export function Button({
  icon,
  children,
  kind = "",
  className = "",
  ...props
}) {
  return (
    <button className={"btn " + kind + " " + className} {...props}>
      {icon && <Icon name={icon} />} {children}
    </button>
  );
}
// The card's own notes from the Create page, shown after answering
// and on the back of a flashcard.
export function CardNote({ text, className = "" }) {
  return (
    <div className={"card-note " + className}>
      <Icon name="note" size={15} />
      <p>
        <span className="card-note-label">Note</span>
        {text}
      </p>
    </div>
  );
}
export function Tool({ icon, label, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="tool"
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}
export function Logo() {
  return (
    <span className="qlogo" aria-hidden="true">
      Q
    </span>
  );
}
export function Modal({ title, children, close, wide = false }) {
  const ref = useRef();
  const onClose = useRef(close);
  onClose.current = close;
  useEffect(() => {
    const previous = document.activeElement,
      dialog = ref.current;
    dialog.showModal();
    return () => {
      dialog.close();
      previous?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={"dialog " + (wide ? "wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        onClose.current();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialog-inner">
        <header className="row between">
          <h2>{title}</h2>
          <Tool icon="close" label="Close dialog" onClick={close} />
        </header>
        {children}
      </div>
    </dialog>
  );
}
// A row that opens something, with an optional ⋯ menu beside it. The menu sits
// outside the main button so neither control is nested in the other.
export function ItemRow({
  icon = "cards",
  title,
  meta,
  onOpen,
  menu,
  className = "",
}) {
  return (
    <div className={"item-row " + className}>
      <button className="item-main" onClick={onOpen}>
        <span className="set-icon">
          <Icon name={icon} />
        </span>
        <span className="item-text">
          <strong>{title}</strong>
          {meta && <small>{meta}</small>}
        </span>
      </button>
      {menu?.length ? (
        <Menu label={"Options for " + title} items={menu} />
      ) : (
        <Icon name="right" className="item-chevron" />
      )}
    </div>
  );
}
export function SetList({ sets, onOpen, menuFor }) {
  return (
    <div className="set-list">
      {sets.length ? (
        sets.map((s) => (
          <ItemRow
            key={s.id}
            title={s.title}
            meta={
              s.cards.length +
              (s.cards.length === 1 ? " term" : " terms") +
              (s.folder ? " · " + s.folder : "")
            }
            onOpen={() => onOpen(s)}
            menu={menuFor?.(s)}
          />
        ))
      ) : (
        <p className="muted">No sets here yet.</p>
      )}
    </div>
  );
}
// Dropdown menu. items: { label, icon, onClick, danger, disabled, checked }
// plus "divider" and { heading } entries. Opens below its trigger, flips to
// stay on screen, and supports arrow keys, Home/End and Escape.
export function Menu({
  items,
  label = "More options",
  icon = "more",
  trigger,
  align = "end",
  className = "",
}) {
  const [open, setOpen] = useState(false),
    [pos, setPos] = useState(null),
    button = useRef(),
    panel = useRef();
  const close = (focus = false) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    // The browser's top layer draws above everything, including 3D flashcards.
    try {
      panel.current.showPopover?.();
    } catch {}
    const b = button.current.getBoundingClientRect(),
      p = panel.current.getBoundingClientRect(),
      gap = 6;
    let left = align === "end" ? b.right - p.width : b.left;
    left = Math.max(8, Math.min(left, innerWidth - p.width - 8));
    let top = b.bottom + gap;
    if (top + p.height > innerHeight - 8 && b.top - gap - p.height > 8)
      top = b.top - gap - p.height;
    setPos({ left, top });
    panel.current.querySelector("[role=menuitem]:not(:disabled)")?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => {
      if (
        !panel.current?.contains(e.target) &&
        !button.current?.contains(e.target)
      )
        close();
    };
    const dismiss = () => close();
    document.addEventListener("pointerdown", away);
    addEventListener("resize", dismiss);
    addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      removeEventListener("resize", dismiss);
      removeEventListener("scroll", dismiss, true);
    };
  }, [open]);
  function keys(e) {
    const all = [
        ...panel.current.querySelectorAll("[role=menuitem]:not(:disabled)"),
      ],
      at = all.indexOf(document.activeElement);
    const move = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: all.length - 1,
    }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      all[(move + all.length) % all.length]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  }
  return (
    <>
      {trigger ? (
        React.cloneElement(trigger, {
          ref: button,
          "aria-haspopup": "menu",
          "aria-expanded": open,
          onClick: (e) => {
            e.stopPropagation();
            setOpen(!open);
          },
        })
      ) : (
        <button
          ref={button}
          type="button"
          className={"tool menu-trigger " + className}
          aria-label={label}
          title={label}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
        >
          <Icon name={icon} />
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            popover="manual"
            aria-label={label}
            className="menu"
            style={
              pos ? { left: pos.left, top: pos.top } : { visibility: "hidden" }
            }
            onKeyDown={keys}
          >
            {items.filter(Boolean).map((item, i) =>
              item === "divider" ? (
                <hr key={i} />
              ) : item.heading ? (
                <div className="menu-heading" key={i}>
                  {item.heading}
                </div>
              ) : (
                <button
                  key={i}
                  role="menuitem"
                  type="button"
                  disabled={item.disabled}
                  className={item.danger ? "danger-item" : ""}
                  onClick={(e) => {
                    e.stopPropagation();
                    close(!item.keepFocus);
                    item.onClick?.();
                  }}
                >
                  {item.icon && <Icon name={item.icon} size={18} />}
                  <span>{item.label}</span>
                  {item.checked !== undefined && (
                    <span
                      className={"menu-switch " + (item.checked ? "on" : "")}
                      aria-hidden="true"
                    />
                  )}
                </button>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
// A floating panel opened by a trigger button (for richer content than a
// Menu): positioned like Menu, closed by Escape or a click outside.
export function Popover({
  trigger,
  children,
  label,
  className = "",
  align = "end",
}) {
  const [open, setOpen] = useState(false),
    [pos, setPos] = useState(null),
    button = useRef(),
    panel = useRef();
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    // The browser's top layer draws above everything, including 3D flashcards.
    try {
      panel.current.showPopover?.();
    } catch {}
    const place = () => {
      const b = button.current.getBoundingClientRect(),
        p = panel.current.getBoundingClientRect();
      let left = align === "end" ? b.right - p.width : b.left;
      left = Math.max(8, Math.min(left, innerWidth - p.width - 8));
      // Below if it fits, else above; if neither fits, the roomier side,
      // scrolling inside. Never over the trigger.
      const below = innerHeight - b.bottom - 16,
        above = b.top - 16,
        h = panel.current.scrollHeight;
      const down = h <= below || (h > above && below >= above);
      const maxHeight = Math.max(160, down ? below : above);
      setPos({
        left,
        top: down
          ? b.bottom + 8
          : Math.max(8, b.top - 8 - Math.min(h, maxHeight)),
        // Only a panel taller than the screen scrolls: a scrolling layer
        // lets Chrome paint 3D flashcards between its background and text.
        ...(h > maxHeight ? { maxHeight, overflowY: "auto" } : {}),
      });
    };
    place();
    panel.current
      .querySelector("input, button")
      ?.focus({ preventScroll: true });
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => {
      if (
        !panel.current?.contains(e.target) &&
        !button.current?.contains(e.target)
      )
        setOpen(false);
    };
    const esc = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  return (
    <>
      {React.cloneElement(trigger, {
        ref: button,
        "aria-haspopup": "dialog",
        "aria-expanded": open,
        "aria-label": trigger.props["aria-label"] || label,
        onClick: (e) => {
          e.stopPropagation();
          setOpen(!open);
        },
      })}
      {open &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            popover="manual"
            aria-label={label}
            className={"popover " + className}
            style={pos || { visibility: "hidden" }}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
// Pill-shaped single choice, e.g. System / Light / Dark.
export function Segmented({ value, options, onChange, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          className={value === v ? "on" : ""}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
// On/off switch styled like Quizlet's toggles.
export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className={"toggle" + (disabled ? " disabled" : "")}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={!!checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span aria-hidden="true" />
    </label>
  );
}
// A confirmation dialog for destructive actions.
export function Confirm({ title, body, action = "Delete", cancel = "Cancel", onConfirm, close }) {
  return (
    <Modal title={title} close={close}>
      <p className="muted">{body}</p>
      <div className="row end">
        <Button onClick={close}>{cancel}</Button>
        <Button
          kind="danger-solid"
          onClick={() => {
            onConfirm();
            close();
          }}
        >
          {action}
        </Button>
      </div>
    </Modal>
  );
}

export const libraryTabs = [
  ["flashcards", "Flashcard sets"],
  ["folders", "Folders"],
  ["guides", "Study guides"],
  ["tests", "Practice tests"],
  ["podcasts", "Podcasts"],
  ["activities", "Activity"],
];
export function LibraryTabs({ current }) {
  return (
    <div className="lib-tabs" role="tablist" aria-label="Your library">
      {libraryTabs.map(([p, label]) => (
        <button
          key={p}
          role="tab"
          aria-selected={current === p}
          className={current === p ? "on" : ""}
          onClick={() => go("/" + p)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
