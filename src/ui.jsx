import React, { useEffect, useRef } from "react";
import {
  Menu,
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
  Sparkles,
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
} from "lucide-react";
const icons = {
  menu: Menu,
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
  spark: Sparkles,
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
export function SetList({ sets, onOpen }) {
  return (
    <div className="set-list">
      {sets.length ? (
        sets.map((s) => (
          <button key={s.id} className="set-item" onClick={() => onOpen(s)}>
            <span className="set-icon">
              <Icon name="cards" />
            </span>
            <span>
              <strong>{s.title}</strong>
              <small>
                {s.cards.length} terms{s.folder ? " · " + s.folder : ""}
              </small>
            </span>
            <Icon name="right" />
          </button>
        ))
      ) : (
        <p className="muted">No sets here yet.</p>
      )}
    </div>
  );
}
export function LeaderArt() {
  return (
    <div className="leader-art" aria-hidden="true">
      <div className="confetti" />
      <div className="leader-paper">
        {["#5848ef", "#fc8cd6", "#ff956d", "#30cccb"].map((color, i) => (
          <div key={color} className="leader-line">
            <i style={{ background: color }}>
              <Icon name={i ? "star" : "user"} size={14} />
            </i>
            <span>
              <b
                style={{
                  width: [85, 60, 32, 78][i] + "%",
                  background: i ? "#48caff" : "#4adcb6",
                }}
              />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
export function PlayerArt() {
  return (
    <div className="player-art" aria-hidden="true">
      <div className="mini-player">
        <div className="mini-title">
          <i />
          <span />
        </div>
        <b className="timeline" />
        <div className="mini-controls">
          <Icon name="reset" size={20} />
          <i>
            <Icon name="play" size={19} />
          </i>
          <Icon name="reset" size={20} />
        </div>
      </div>
    </div>
  );
}
