import React, { useState } from 'react';

export function useMultiSelect(visibleIds: number[]) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleOne = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    setSelectedIds((prev) =>
      allSelected
        ? prev.filter((id) => !visibleIds.includes(id))
        : Array.from(new Set([...prev, ...visibleIds]))
    );
  };

  const clear = () => setSelectedIds([]);

  return { selectedIds, setSelectedIds, allSelected, toggleOne, toggleAll, clear };
}

interface AdminSelectionBarProps {
  totalCount: number;
  selectedCount: number;
  allSelected: boolean;
  onToggleAll: () => void;
  onClear: () => void;
  children?: React.ReactNode;
}

export const AdminSelectionBar: React.FC<AdminSelectionBarProps> = ({
  totalCount,
  selectedCount,
  allSelected,
  onToggleAll,
  onClear,
  children,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E8E8E8] bg-white px-4 py-2.5 text-xs">
      <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#111111]">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={onToggleAll}
          disabled={totalCount === 0}
          className="h-3.5 w-3.5 accent-[#111111]"
        />
        {selectedCount > 0 ? `${selectedCount} selected` : `Select All (${totalCount})`}
      </label>

      {selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {children}
          <button
            type="button"
            onClick={onClear}
            className="rounded border border-[#E8E8E8] px-2.5 py-1 text-[11px] font-medium text-[#52525B] hover:bg-[#F5F2EC]"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
};
