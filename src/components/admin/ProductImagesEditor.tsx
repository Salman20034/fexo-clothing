import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, FolderOpen, Image as ImageIcon, Link2, Plus, Search, Star, Trash2, Upload, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';

export interface ProductImageDraft {
  id?: number;
  url: string;
  svg_type?: string;
  angle_label?: string;
  alt_text?: string;
  sort_order?: number;
}

interface MediaAsset {
  id: number;
  filename: string;
  title: string;
  url: string;
  media_type: 'image' | 'video';
  folder: string;
  alt_text: string;
}

interface ProductImagesEditorProps {
  images: ProductImageDraft[];
  onChange: (next: ProductImageDraft[]) => void;
  defaultAltText?: string;
  defaultSvgType?: string;
}

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}"`));
    reader.readAsDataURL(file);
  });

export const ProductImagesEditor: React.FC<ProductImagesEditorProps> = ({
  images,
  onChange,
  defaultAltText = '',
  defaultSvgType = 'tee',
}) => {
  const { showToast } = useStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlDraft, setUrlDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Uploads / Media Library picker modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaItems, setMediaItems] = useState<MediaAsset[]>([]);
  const [mediaSearch, setMediaSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'uploads'>('uploads');

  const loadMediaLibrary = async () => {
    setMediaLoading(true);
    try {
      const res = await apiFetch<{ media: MediaAsset[] }>('/api/admin/media', { useAdminToken: true });
      setMediaItems((res.media || []).filter((m) => m.media_type === 'image'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load uploads', 'error');
    } finally {
      setMediaLoading(false);
    }
  };

  useEffect(() => {
    if (pickerOpen) {
      loadMediaLibrary();
    }
  }, [pickerOpen]);

  const appendImages = (entries: Array<{ url: string; alt_text?: string; angle_label?: string }>) => {
    const next = [...images];
    for (const entry of entries) {
      const cleanUrl = entry.url.trim();
      if (!cleanUrl) continue;
      const idx = next.length;
      next.push({
        url: cleanUrl,
        svg_type: defaultSvgType,
        angle_label: entry.angle_label || (idx === 0 ? 'Front Studio' : idx === 1 ? 'Detail View' : `Angle ${idx + 1}`),
        alt_text: entry.alt_text || defaultAltText,
      });
    }
    onChange(next);
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      showToast('Please select image files (JPG, PNG, WebP, etc.)', 'error');
      return;
    }

    setUploading(true);
    const uploaded: Array<{ url: string; alt_text?: string }> = [];
    try {
      for (const file of files) {
        const dataBase64 = await readFileAsDataUrl(file);
        const res = await apiFetch<{ id: number; url: string }>('/api/admin/media/upload', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify({
            filename: file.name,
            title: file.name.replace(/\.[^.]+$/, ''),
            dataBase64,
            mediaType: 'image',
            folder: 'Products',
            altText: defaultAltText || file.name.replace(/\.[^.]+$/, ''),
          }),
        });
        uploaded.push({
          url: res.url,
          alt_text: defaultAltText || file.name.replace(/\.[^.]+$/, ''),
        });
      }
      if (uploaded.length > 0) {
        appendImages(uploaded);
        if (pickerOpen) {
          await loadMediaLibrary();
        }
        showToast(`Uploaded ${uploaded.length} product image${uploaded.length > 1 ? 's' : ''}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAddUrl = () => {
    const clean = urlDraft.trim();
    if (!clean) return;
    appendImages([{ url: clean }]);
    setUrlDraft('');
  };

  const updateRow = (idx: number, patch: Partial<ProductImageDraft>) => {
    const next = [...images];
    next[idx] = { ...next[idx], ...patch };
    onChange(next);
  };

  const moveRow = (from: number, to: number) => {
    if (to < 0 || to >= images.length) return;
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  const makePrimary = (idx: number) => {
    if (idx === 0) return;
    moveRow(idx, 0);
  };

  const removeRow = (idx: number) => {
    onChange(images.filter((_, i) => i !== idx));
  };

  const toggleFromLibrary = (asset: MediaAsset) => {
    const existingIdx = images.findIndex((im) => im.url === asset.url);
    if (existingIdx >= 0) {
      removeRow(existingIdx);
    } else {
      appendImages([{ url: asset.url, alt_text: asset.alt_text || asset.title || defaultAltText }]);
    }
  };

  const filteredMedia = mediaItems.filter((m) => {
    const isUpload = m.url.startsWith('/uploads/') || m.folder.toLowerCase() === 'products';
    const sourceOk = sourceFilter === 'all' || isUpload;
    const q = mediaSearch.trim().toLowerCase();
    const searchOk =
      !q ||
      m.title.toLowerCase().includes(q) ||
      m.filename.toLowerCase().includes(q) ||
      m.folder.toLowerCase().includes(q) ||
      m.url.toLowerCase().includes(q);
    return sourceOk && searchOk;
  });

  return (
    <div className="space-y-3 rounded-md border border-[#E8E8E8] bg-[#FAFAFA] p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-[#111111]">
            Product Images <span className="ml-1 font-mono text-[11px] text-[#52525B]">({images.length})</span>
          </p>
          <p className="text-[11px] text-[#52525B]">Upload local images, choose from Uploads / Media Library, or add URLs. First image is primary.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => handleUploadFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded bg-[#111111] px-3 text-[11px] font-semibold text-white hover:bg-[#27272A] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" /> {uploading ? 'Uploading...' : 'Upload Image'}
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[#111111] bg-white px-3 text-[11px] font-semibold text-[#111111] hover:bg-[#F5F2EC]"
          >
            <FolderOpen className="h-3.5 w-3.5" /> From Uploads
          </button>
        </div>
      </div>

      {/* Quick Add URL bar */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2 className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#A1A1AA]" />
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            placeholder="Paste image URL or /uploads/... path"
            className="h-8 w-full rounded border border-[#E8E8E8] bg-white pl-8 pr-3 text-xs"
          />
        </div>
        <button
          type="button"
          onClick={handleAddUrl}
          className="inline-flex h-8 items-center gap-1 rounded border border-[#E8E8E8] bg-white px-3 text-[11px] font-semibold text-[#111111] hover:bg-[#F5F2EC]"
        >
          <Plus className="h-3.5 w-3.5" /> Add URL
        </button>
      </div>

      {/* Dropzone / Image Cards */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleUploadFiles(e.dataTransfer.files);
        }}
        className={`space-y-2 rounded border border-dashed p-2.5 transition-colors ${
          dragActive ? 'border-[#111111] bg-[#F5F2EC]' : 'border-[#D4D4D8] bg-white'
        }`}
      >
        {images.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-5 text-center text-[#52525B]">
            <ImageIcon className="mb-1.5 h-6 w-6 text-[#A1A1AA]" />
            <p className="font-medium text-[#111111]">Drop product photos here, or click &ldquo;Upload Image&rdquo; / &ldquo;From Uploads&rdquo;</p>
            <p className="mt-0.5 text-[11px]">Supports JPG, PNG, WebP (up to 8 MB each)</p>
          </div>
        ) : (
          images.map((im, idx) => (
            <div key={`${im.id ?? 'new'}-${idx}`} className="flex flex-wrap items-center gap-2.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-2">
              <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded border border-[#E8E8E8] bg-[#F5F2EC]">
                {im.url ? (
                  <img src={im.url} alt={im.alt_text || `Product ${idx + 1}`} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#A1A1AA]">
                    <ImageIcon className="h-4 w-4" />
                  </div>
                )}
                {idx === 0 && (
                  <span className="absolute inset-x-0 bottom-0 bg-[#111111]/85 py-0.5 text-center text-[9px] font-bold uppercase tracking-wider text-white">
                    Primary
                  </span>
                )}
              </div>

              <div className="grid min-w-[200px] flex-1 gap-1.5 sm:grid-cols-12">
                <input
                  value={im.url}
                  onChange={(e) => updateRow(idx, { url: e.target.value })}
                  placeholder="Image URL"
                  className="h-7 rounded border border-[#E8E8E8] bg-white px-2 font-mono text-[11px] sm:col-span-6"
                />
                <input
                  value={im.angle_label || ''}
                  onChange={(e) => updateRow(idx, { angle_label: e.target.value })}
                  placeholder="Angle (e.g. Front Studio)"
                  className="h-7 rounded border border-[#E8E8E8] bg-white px-2 text-[11px] sm:col-span-3"
                />
                <input
                  value={im.alt_text || ''}
                  onChange={(e) => updateRow(idx, { alt_text: e.target.value })}
                  placeholder="Alt text"
                  className="h-7 rounded border border-[#E8E8E8] bg-white px-2 text-[11px] sm:col-span-3"
                />
              </div>

              <div className="flex items-center gap-1">
                {idx > 0 && (
                  <button
                    type="button"
                    onClick={() => makePrimary(idx)}
                    title="Set as Primary Image"
                    className="rounded border border-[#E8E8E8] bg-white px-2 py-1 text-[10px] font-semibold text-[#111111] hover:bg-[#F5F2EC]"
                  >
                    <Star className="inline h-3 w-3 mr-0.5" /> Primary
                  </button>
                )}
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveRow(idx, idx - 1)}
                  title="Move up"
                  className="rounded p-1 hover:bg-[#E8E8E8] disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === images.length - 1}
                  onClick={() => moveRow(idx, idx + 1)}
                  title="Move down"
                  className="rounded p-1 hover:bg-[#E8E8E8] disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  title="Remove image"
                  className="rounded p-1 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Uploads / Media Library Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-md bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] px-5 py-3.5">
              <div>
                <h4 className="font-serif text-lg font-semibold text-[#111111]">Select Images from Uploads</h4>
                <p className="text-[11px] text-[#52525B]">Click images to add or remove them from this product.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded bg-[#111111] px-3 text-[11px] font-semibold text-white hover:bg-[#27272A] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> {uploading ? 'Uploading...' : 'Upload New'}
                </button>
                <button type="button" onClick={() => setPickerOpen(false)} className="rounded p-1 hover:bg-[#F5F2EC]">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] bg-[#FAFAFA] px-5 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSourceFilter('uploads')}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    sourceFilter === 'uploads' ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8] bg-white text-[#52525B]'
                  }`}
                >
                  Uploads &amp; Products
                </button>
                <button
                  type="button"
                  onClick={() => setSourceFilter('all')}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                    sourceFilter === 'all' ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8] bg-white text-[#52525B]'
                  }`}
                >
                  All Media Library ({mediaItems.length})
                </button>
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#A1A1AA]" />
                <input
                  value={mediaSearch}
                  onChange={(e) => setMediaSearch(e.target.value)}
                  placeholder="Search filename or title..."
                  className="h-7 w-56 rounded border border-[#E8E8E8] bg-white pl-8 pr-2.5 text-[11px]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {mediaLoading ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] animate-pulse rounded border border-[#E8E8E8] bg-[#F5F2EC]" />
                  ))}
                </div>
              ) : filteredMedia.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded border border-dashed border-[#D4D4D8] py-12 text-center text-[#52525B]">
                  <ImageIcon className="mb-2 h-7 w-7 text-[#A1A1AA]" />
                  <p className="text-xs font-semibold text-[#111111]">
                    {sourceFilter === 'uploads' ? 'No uploaded product images found yet.' : 'No matching images in Media Library.'}
                  </p>
                  <p className="mt-1 text-[11px]">
                    Click &ldquo;Upload New&rdquo; to upload files into <code className="rounded bg-[#F5F2EC] px-1">/uploads</code>
                    {sourceFilter === 'uploads' ? ', or switch to "All Media Library".' : '.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {filteredMedia.map((asset) => {
                    const selected = images.some((im) => im.url === asset.url);
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => toggleFromLibrary(asset)}
                        className={`group relative flex flex-col overflow-hidden rounded border text-left transition-all ${
                          selected
                            ? 'border-[#111111] ring-2 ring-[#111111]'
                            : 'border-[#E8E8E8] hover:border-[#111111]'
                        }`}
                      >
                        <div className="relative aspect-[3/4] w-full bg-[#F5F2EC]">
                          <img src={asset.url} alt={asset.alt_text || asset.title} className="h-full w-full object-cover" />
                          {selected && (
                            <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#111111] text-white shadow">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <div className="bg-white p-2">
                          <p className="truncate text-[11px] font-semibold text-[#111111]">{asset.title || asset.filename}</p>
                          <p className="truncate font-mono text-[10px] text-[#52525B]">{asset.folder}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E8E8E8] px-5 py-3">
              <span className="text-[11px] text-[#52525B]">{images.length} image(s) attached to product</span>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded bg-[#111111] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
