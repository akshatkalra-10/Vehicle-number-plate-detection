import React, { useState, useEffect } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';

export default function Watchlist() {
  const { user } = useAuth();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [newPlate, setNewPlate] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newReason, setNewReason] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) loadWatchlist();
  }, [user]);

  const loadWatchlist = async () => {
    try {
      const { data, error } = await supabase
        .from('watchlist')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setEntries(data || []);
    } catch (err) {
      console.error('Watchlist load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    if (!newPlate.trim()) {
      setError('Plate number is required');
      return;
    }
    try {
      if (editingId) {
        const { error } = await supabase
          .from('watchlist')
          .update({ plate_text: newPlate.toUpperCase().trim(), label: newLabel.trim(), reason: newReason.trim() })
          .eq('id', editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('watchlist').insert({
          user_id: user.id,
          plate_text: newPlate.toUpperCase().trim(),
          label: newLabel.trim() || null,
          reason: newReason.trim() || null,
          is_active: true,
        });
        if (error) throw error;
      }
      setNewPlate('');
      setNewLabel('');
      setNewReason('');
      setShowAdd(false);
      setEditingId(null);
      loadWatchlist();
    } catch (err) {
      setError(err.message || 'Failed to save');
    }
  };

  const handleEdit = (entry) => {
    setEditingId(entry.id);
    setNewPlate(entry.plate_text);
    setNewLabel(entry.label || '');
    setNewReason(entry.reason || '');
    setShowAdd(true);
  };

  const handleToggle = async (id, isActive) => {
    try {
      await supabase.from('watchlist').update({ is_active: !isActive }).eq('id', id);
      setEntries(prev => prev.map(e => e.id === id ? { ...e, is_active: !isActive } : e));
    } catch (err) {
      console.error('Toggle error:', err);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Remove this plate from the watchlist?')) return;
    try {
      await supabase.from('watchlist').delete().eq('id', id);
      setEntries(prev => prev.filter(e => e.id !== id));
    } catch (err) {
      console.error('Delete error:', err);
    }
  };

  const labelColors = {
    'Stolen': 'bg-red-100 dark:bg-red-500/10 text-red-700 dark:text-red-400',
    'VIP': 'bg-purple-100 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400',
    'Employee': 'bg-blue-100 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400',
    'Wanted': 'bg-amber-100 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400',
    'Suspicious': 'bg-orange-100 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400',
  };

  const getLabelColor = (label) => {
    return labelColors[label] || 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300';
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Watchlist</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            Get alerts when specific plates are detected
          </p>
        </div>
        <button
          onClick={() => { setShowAdd(!showAdd); setEditingId(null); setNewPlate(''); setNewLabel(''); setNewReason(''); setError(''); }}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-medium hover:from-indigo-600 hover:to-purple-700 transition-all shadow-lg shadow-indigo-500/25 text-sm"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Plate
        </button>
      </div>

      {/* Add/Edit Form */}
      {showAdd && (
        <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 p-6 animate-slide-down">
          <h3 className="text-lg font-semibold text-slate-800 dark:text-white mb-4">
            {editingId ? 'Edit Watchlist Entry' : 'Add to Watchlist'}
          </h3>
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-1">Plate Number *</label>
                <input
                  type="text"
                  value={newPlate}
                  onChange={(e) => setNewPlate(e.target.value)}
                  placeholder="e.g., MH 12 AB 1234"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-slate-400 font-mono uppercase"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-1">Label</label>
                <select
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">Select label...</option>
                  <option value="Stolen">Stolen Vehicle</option>
                  <option value="VIP">VIP</option>
                  <option value="Employee">Employee</option>
                  <option value="Wanted">Wanted</option>
                  <option value="Suspicious">Suspicious</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-600 dark:text-slate-300 mb-1">Reason</label>
                <input
                  type="text"
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder="Optional note..."
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-slate-400"
                />
              </div>
            </div>
            {error && (
              <p className="text-sm text-red-500">{error}</p>
            )}
            <div className="flex gap-3">
              <button
                type="submit"
                className="px-6 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-medium text-sm transition-colors"
              >
                {editingId ? 'Update' : 'Add to Watchlist'}
              </button>
              <button
                type="button"
                onClick={() => { setShowAdd(false); setEditingId(null); }}
                className="px-6 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 font-medium text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Watchlist table */}
      <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : entries.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80">
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Plate</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Label</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Reason</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Added</th>
                  <th className="px-6 py-3 text-right text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/50">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors group">
                    <td className="px-6 py-3">
                      <button
                        onClick={() => handleToggle(entry.id, entry.is_active)}
                        className={`relative w-10 h-5 rounded-full transition-colors duration-200 ${
                          entry.is_active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      >
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                          entry.is_active ? 'left-5' : 'left-0.5'
                        }`} />
                      </button>
                    </td>
                    <td className="px-6 py-3">
                      <span className="inline-flex items-center px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-white font-mono font-bold text-sm tracking-wider">
                        {entry.plate_text}
                      </span>
                    </td>
                    <td className="px-6 py-3">
                      {entry.label ? (
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getLabelColor(entry.label)}`}>
                          {entry.label}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-sm">—</span>
                      )}
                    </td>
                    <td className="px-6 py-3 text-sm text-slate-600 dark:text-slate-300 max-w-[200px] truncate">
                      {entry.reason || '—'}
                    </td>
                    <td className="px-6 py-3 text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(entry.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => handleEdit(entry)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
                          title="Edit"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => handleDelete(entry.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                          title="Delete"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-16 text-center text-slate-400 dark:text-slate-500">
            <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
            <p className="font-medium">No plates on your watchlist</p>
            <p className="text-sm mt-1">Add plates to get notified when they're detected</p>
          </div>
        )}
      </div>
    </div>
  );
}
