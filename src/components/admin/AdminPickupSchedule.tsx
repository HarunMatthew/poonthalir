import { useEffect, useState } from 'react';
import { CalendarOff, Clock, Edit3, Plus, Trash2, X } from 'lucide-react';
import type { PickupSlot, PickupSlotAvailability, StoreHoliday } from '../../types';
import {
  createPickupSlot,
  createStoreHoliday,
  deletePickupSlot,
  deleteStoreHoliday,
  fetchPickupSlotAvailability,
  type PickupSlotInput,
  updatePickupSlot,
} from '../../lib/dataService';
import { formatDateShort, getIstDateIso } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';

interface AdminPickupScheduleProps {
  slots: PickupSlot[];
  holidays: StoreHoliday[];
  onRefresh: () => Promise<void>;
}

export function AdminPickupSchedule({ slots, holidays, onRefresh }: AdminPickupScheduleProps) {
  const { showToast } = useToast();
  const [inspectDate, setInspectDate] = useState(getIstDateIso(0));
  const [availability, setAvailability] = useState<PickupSlotAvailability[]>([]);
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [maxCapacity, setMaxCapacity] = useState('15');
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState('1');
  const [saving, setSaving] = useState(false);

  const [holidayDate, setHolidayDate] = useState(getIstDateIso(1));
  const [holidayReason, setHolidayReason] = useState('');

  useEffect(() => {
    fetchPickupSlotAvailability(inspectDate)
      .then((res) => setAvailability(res.slots))
      .catch(() => setAvailability([]));
  }, [inspectDate, slots, holidays]);

  const openCreateSlot = () => {
    setEditingId(null);
    setLabel('');
    setStartTime('09:00');
    setEndTime('11:00');
    setMaxCapacity('15');
    setIsActive(true);
    setDisplayOrder(String(slots.length + 1));
    setSlotModalOpen(true);
  };

  const openEditSlot = (slot: PickupSlot) => {
    setEditingId(slot.id);
    setLabel(slot.label);
    setStartTime(slot.start_time.slice(0, 5));
    setEndTime(slot.end_time.slice(0, 5));
    setMaxCapacity(String(slot.max_capacity));
    setIsActive(slot.is_active);
    setDisplayOrder(String(slot.display_order));
    setSlotModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || endTime <= startTime) {
      showToast('Invalid slot', 'error', 'Label is required and end time must be after start time.');
      return;
    }
    const payload: PickupSlotInput = {
      label: label.trim(),
      start_time: startTime,
      end_time: endTime,
      max_capacity: Math.max(1, Number(maxCapacity) || 15),
      is_active: isActive,
      display_order: Number(displayOrder) || 0,
    };

    setSaving(true);
    try {
      if (editingId) {
        await updatePickupSlot(editingId, payload);
        showToast('Pickup slot updated', 'success');
      } else {
        await createPickupSlot(payload);
        showToast('Pickup slot added', 'success');
      }
      setSlotModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast('Save failed', 'error', err instanceof Error ? err.message : 'Unable to save slot');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlot = async (slot: PickupSlot) => {
    if (!window.confirm(`Remove slot "${slot.label}"?`)) return;
    try {
      await deletePickupSlot(slot.id);
      showToast('Pickup slot removed', 'success');
      await onRefresh();
    } catch (err) {
      showToast('Delete failed', 'error', err instanceof Error ? err.message : 'Unable to remove slot');
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate) return;
    try {
      await createStoreHoliday(holidayDate, holidayReason.trim() || 'Store Holiday');
      setHolidayReason('');
      showToast('Store holiday blocked', 'success', holidayDate);
      await onRefresh();
    } catch (err) {
      showToast('Failed', 'error', err instanceof Error ? err.message : 'Unable to add holiday');
    }
  };

  const handleRemoveHoliday = async (h: StoreHoliday) => {
    try {
      await deleteStoreHoliday(h.id);
      showToast('Holiday removed', 'success', h.holiday_date);
      await onRefresh();
    } catch (err) {
      showToast('Failed', 'error', err instanceof Error ? err.message : 'Unable to remove holiday');
    }
  };

  const bookedBySlot = new Map(availability.map((a) => [a.id, a.booked_count]));

  return (
    <div className="space-y-8">
      {/* Pickup Slots Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Pickup Time Slots (Asia/Kolkata IST)
            </h2>
            <p className="text-sm text-[#BDBDBD]">
              Configure pickup windows, capacities, and view bookings per date.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="date"
              value={inspectDate}
              onChange={(e) => setInspectDate(e.target.value)}
              aria-label="Inspect bookings for date"
              className="rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={openCreateSlot}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]"
            >
              <Plus className="h-4 w-4" />
              Add Slot
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {slots.map((slot) => {
            const booked = bookedBySlot.get(slot.id) || 0;
            return (
              <div key={slot.id} className="luxury-card rounded-2xl p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37]">
                      <Clock className="h-3.5 w-3.5" />
                      {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        slot.is_active
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-white/10 text-[#BDBDBD]'
                      }`}
                    >
                      {slot.is_active ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <h3 className="mt-2 font-semibold text-white">{slot.label}</h3>
                  <p className="mt-2 text-xs text-[#BDBDBD]">
                    Booked on {formatDateShort(inspectDate)}:{' '}
                    <strong className="text-[#F5D76E]">
                      {booked} / {slot.max_capacity}
                    </strong>
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-white/10 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openEditSlot(slot)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#0B0B0B] text-[#F5D76E]"
                    aria-label="Edit slot"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSlot(slot)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/30 bg-[#0B0B0B] text-red-400"
                    aria-label="Delete slot"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Holidays & Blocked Dates */}
      <div className="luxury-card rounded-2xl p-6 space-y-5">
        <div>
          <h3 className="flex items-center gap-2 font-display text-xl font-bold text-white">
            <CalendarOff className="h-5 w-5 text-[#D4AF37]" />
            Unavailable Dates &amp; Store Holidays
          </h3>
          <p className="text-xs text-[#BDBDBD] mt-1">
            Block public holidays (e.g. Pongal, Deepavali) so customers cannot book pickup slots on closed days.
          </p>
        </div>

        <form onSubmit={handleAddHoliday} className="flex flex-col sm:flex-row gap-3">
          <input
            type="date"
            required
            value={holidayDate}
            onChange={(e) => setHolidayDate(e.target.value)}
            className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="text"
            value={holidayReason}
            onChange={(e) => setHolidayReason(e.target.value)}
            placeholder="Reason (e.g. Pongal Holiday / Stock Audit)"
            className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]"
          >
            Block Date
          </button>
        </form>

        {holidays.length > 0 ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {holidays.map((h) => (
              <div
                key={h.id}
                className="rounded-xl bg-[#0B0B0B] border border-red-500/25 px-4 py-3 flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{formatDateShort(h.holiday_date)}</p>
                  <p className="text-xs text-[#BDBDBD]">{h.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveHoliday(h)}
                  className="text-red-400 hover:text-red-300"
                  aria-label="Remove holiday"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#BDBDBD]">No blocked dates configured.</p>
        )}
      </div>

      {slotModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setSlotModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#151515] border border-[#D4AF37]/40 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-4">
              <h3 className="font-display text-2xl font-bold text-white">
                {editingId ? 'Edit Pickup Slot' : 'Add Pickup Slot'}
              </h3>
              <button type="button" onClick={() => setSlotModalOpen(false)} className="text-[#BDBDBD]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                  Slot Label *
                </label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="9:00 AM – 11:00 AM (Morning)"
                  className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Start Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    End Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Max Bookings *
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={maxCapacity}
                    onChange={(e) => setMaxCapacity(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37] mb-1">
                    Display Order
                  </label>
                  <input
                    type="number"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
                Enable this time slot for customer booking
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#D4AF37]/20">
                <button
                  type="button"
                  onClick={() => setSlotModalOpen(false)}
                  className="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#BDBDBD]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold uppercase text-[#0B0B0B]"
                >
                  {saving ? 'Saving...' : 'Save Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

