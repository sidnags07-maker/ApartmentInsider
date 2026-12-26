// Small line icons (24x24, drawn with the current text color).
type P = { className?: string };
function Icon({ d, className = "h-5 w-5" }: P & { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
export const SearchIcon = (p: P) => <Icon {...p} d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />;
export const PlusIcon = (p: P) => <Icon {...p} d="M12 5v14M5 12h14" />;
export const ChatIcon = (p: P) => <Icon {...p} d="M4 5h16v11H9l-5 4z" />;
export const MapIcon = (p: P) => <Icon {...p} d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14" />;
export const ListIcon = (p: P) => <Icon {...p} d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />;
export const ChevronDownIcon = (p: P) => <Icon {...p} d="m6 9 6 6 6-6" />;
export const ArrowLeftIcon = (p: P) => <Icon {...p} d="M19 12H5M11 6l-6 6 6 6" />;
export const CameraIcon = (p: P) => <Icon {...p} d="M4 8h3l2-3h6l2 3h3v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />;
export const HomeIcon = (p: P) => <Icon {...p} d="M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10" />;
export const InboxIcon = (p: P) => <Icon {...p} d="M4 13V5h16v8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5" />;
export const TrainIcon = (p: P) => <Icon {...p} d="M7 15V6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM7 11h10M9 21l1.5-4M15 21l-1.5-4M10 14h.01M14 14h.01" />;
export const CarIcon = (p: P) => <Icon {...p} d="M5 16v3h2v-2h10v2h2v-3M5 16h14l-1.5-6.5A2 2 0 0 0 15.6 8H8.4a2 2 0 0 0-1.9 1.5zM7.5 13h.01M16.5 13h.01" />;
export const WalkIcon = (p: P) => <Icon {...p} d="M13 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M10 21l2-6 3 3v3M7 12l3-3 3 1 2 3h3" />;
export const SlidersIcon = (p: P) => <Icon {...p} d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4" />;
export const CloseIcon = (p: P) => <Icon {...p} d="M6 6l12 12M18 6 6 18" />;
export const StarIcon = (p: P) => <Icon {...p} d="M12 17l-5 3 1.5-5.5L4 10.5l5.7-.3L12 5l2.3 5.2 5.7.3-4.5 4 1.5 5.5z" />;
export const CheckIcon = (p: P) => <Icon {...p} d="m5 12.5 4.5 4.5L19 7.5" />;
export const PhoneIcon = (p: P) => <Icon {...p} d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z" />;
export const FlagIcon = (p: P) => <Icon {...p} d="M5 21V4M5 4h11l-2 4 2 4H5" />;
export const LockIcon = (p: P) => <Icon {...p} d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />;
export const ShieldIcon = (p: P) => <Icon {...p} d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z" />;
