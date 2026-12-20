interface LoadingOverlayProps {
  stage: string;
}

export function LoadingOverlay({ stage }: LoadingOverlayProps) {
  return (
    <div className="absolute inset-0 z-40 bg-[#FFF9F2]/95 flex flex-col items-center justify-center p-6">
      <div className="w-16 h-16 rounded-2xl bg-[#780C28] border-2 border-[#C8A45C] flex items-center justify-center shadow-lg animate-pulse">
        <svg viewBox="0 0 32 32" className="w-9 h-9" fill="none">
          <path
            d="M16 5c2.4 4.5 5 7.5 5 11a5 5 0 1 1-10 0c0-3.5 2.6-6.5 5-11z"
            fill="#C8A45C"
          />
          <path
            d="M9 12c2.8 1.5 5 4.2 5.4 7.5-3.2-.4-5.7-2.8-5.4-7.5zM23 12c-2.8 1.5-5 4.2-5.4 7.5 3.2-.4 5.7-2.8 5.4-7.5z"
            fill="#FFF9F2"
            opacity="0.9"
          />
        </svg>
      </div>
      <h2 className="font-serif-display text-3xl font-bold text-[#780C28] mt-4">
        Shaadi Seating Solver
      </h2>
      <p className="text-xs font-medium text-[#301D21]/75 mt-1 tracking-wide">{stage}</p>
    </div>
  );
}
