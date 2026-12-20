import { X } from 'lucide-react';
import { API_URL, isLiveAwsMode } from '../../api';
import type { ConnectionStatus, RepairResponse } from '../../types';

interface ExecutionDetailsModalProps {
  isOpen: boolean;
  connectionStatus: ConnectionStatus;
  response: RepairResponse | null;
  onClose: () => void;
}

export function ExecutionDetailsModal({
  isOpen,
  connectionStatus,
  response,
  onClose,
}: ExecutionDetailsModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#301D21]/45 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#FFF9F2] border border-[#C8A45C] shadow-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-serif-display text-2xl font-bold text-[#780C28]">
            Execution Details
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-[#F6EBDD] flex items-center justify-center text-[#301D21] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl bg-[#F6EBDD]/75 border border-[#C8A45C]/45 p-3.5 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[#301D21]/70">Frontend Mode</span>
            <span className="font-semibold">
              {isLiveAwsMode() ? 'Live AWS API' : 'Local Fixture Mock'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#301D21]/70">Connection Status</span>
            <span className="font-semibold uppercase">{connectionStatus}</span>
          </div>
          {isLiveAwsMode() && (
            <div className="flex justify-between gap-2">
              <span className="text-[#301D21]/70">Endpoint</span>
              <span className="font-mono text-[11px] truncate max-w-[220px]">{API_URL}</span>
            </div>
          )}
          {response && (
            <>
              <div className="gold-divider my-2" />
              <div className="flex justify-between">
                <span className="text-[#301D21]/70">Execution Mode</span>
                <span className="font-mono font-semibold">{response.aws_meta.execution_mode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#301D21]/70">Response Status</span>
                <span className="font-semibold">{response.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#301D21]/70">Solver Runtime</span>
                <span className="font-mono font-semibold tabular-nums">
                  {response.aws_meta.duration_ms} ms
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#301D21]/70">Validation</span>
                <span className="font-semibold">
                  {response.quiet_repair.validation.is_valid ? 'Valid (0 violations)' : 'Blocked / Invalid'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#301D21]/70">Request ID</span>
                <span className="font-mono text-[11px] truncate max-w-[220px]">
                  {response.aws_meta.request_id}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
