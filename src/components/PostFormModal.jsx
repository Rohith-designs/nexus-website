import React, { useEffect, useRef, useState } from 'react';
import { Camera, Upload, X } from 'lucide-react';
import { api } from '../api.js';

const DEFAULT_CATEGORIES = [
  'Books',
  'Electronics & Laptops',
  'Tools & Hardware',
  'Home & Kitchen',
  'Clothing',
  'Education',
  'Other',
];

export function PostFormModal({ isOpen, mode, initialPost, onClose, onSaved }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Books');
  const [description, setDescription] = useState('');
  const [generalArea, setGeneralArea] = useState('');
  const [sharingType, setSharingType] = useState('Donate');
  const [returnDate, setReturnDate] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const cameraInputRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (initialPost) {
      setTitle(initialPost.title || '');
      setCategory(initialPost.category || 'Books');
      setDescription(initialPost.description || '');
      setGeneralArea(initialPost.general_area || '');
      setSharingType(initialPost.sharing_type || 'Donate');
      setReturnDate(initialPost.return_date || '');
      setPhotoUrl(initialPost.photo_url || '');
      setPreviewUrl(initialPost.photo_url || '');
    } else {
      setTitle('');
      setCategory('Books');
      setDescription('');
      setGeneralArea('');
      setSharingType('Donate');
      setReturnDate('');
      setPhotoUrl('');
      setPreviewUrl('');
    }
  }, [isOpen, initialPost, mode]);

  if (!isOpen) return null;

  const isResource = (initialPost ? initialPost.post_type : mode) === 'resource';
  const isEditing = Boolean(initialPost);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');

    // Show immediate local preview before/during upload
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setUploadingPhoto(true);
    try {
      const data = await api.uploadPhoto(file);
      setPhotoUrl(data.photo_url);
      setPreviewUrl(data.photo_url);
    } catch (err) {
      setError(err.message);
      setPhotoUrl('');
      setPreviewUrl('');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!title.trim() || !category.trim() || !description.trim() || !generalArea.trim()) {
      setError('Please fill in title, category, description, and general area.');
      return;
    }

    if (isResource && sharingType === 'Lend' && !returnDate.trim()) {
      setError('Please select a return date when lending an item.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        post_type: isResource ? 'resource' : 'need',
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        general_area: generalArea.trim(),
        ...(isResource
          ? {
              sharing_type: sharingType,
              return_date: sharingType === 'Lend' ? returnDate : null,
              photo_url: photoUrl || null,
            }
          : {}),
      };

      const res = isEditing
        ? await api.updatePost(initialPost.id, payload)
        : await api.createPost(payload);

      onSaved(res.post, isEditing);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-header">
          <h3>
            {isEditing
              ? `Edit ${isResource ? 'Resource' : 'Need'}`
              : isResource
              ? 'Add Resource'
              : 'Post a Need'}
          </h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="post-title">Title</label>
            <input
              id="post-title"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isResource ? 'e.g., Clean Code paperback book' : 'e.g., Need a laptop for classes'
              }
              required
            />
          </div>

          <div className="field">
            <label htmlFor="post-category">Category</label>
            <select
              id="post-category"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {DEFAULT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="post-area">General Area</label>
            <input
              id="post-area"
              className="input"
              value={generalArea}
              onChange={(e) => setGeneralArea(e.target.value)}
              placeholder="e.g., Indiranagar, North Campus, Downtown"
              required
            />
            <span className="field-hint">
              Only your general area is visible publicly. Your full address stays private.
            </span>
          </div>

          {isResource && (
            <>
              <div className="field">
                <label htmlFor="post-sharing-type">Sharing Type</label>
                <select
                  id="post-sharing-type"
                  className="select"
                  value={sharingType}
                  onChange={(e) => setSharingType(e.target.value)}
                >
                  <option value="Donate">Donate</option>
                  <option value="Lend">Lend</option>
                  <option value="Exchange">Exchange</option>
                </select>
              </div>

              {sharingType === 'Lend' && (
                <div className="field">
                  <label htmlFor="post-return-date">Return Date (required for Lend)</label>
                  <input
                    id="post-return-date"
                    type="date"
                    className="input"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="field">
                <label>Item Photo</label>
                <div className="row-wrap">
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileSelect}
                    style={{ display: 'none' }}
                    aria-label="Take photo with camera"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileSelect}
                    style={{ display: 'none' }}
                    aria-label="Upload photo from device"
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => cameraInputRef.current?.click()}
                    disabled={uploadingPhoto}
                  >
                    <Camera size={16} />
                    <span>Take Photo</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingPhoto}
                  >
                    <Upload size={16} />
                    <span>Upload from Device</span>
                  </button>
                  {previewUrl && (
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => {
                        setPhotoUrl('');
                        setPreviewUrl('');
                      }}
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
                {uploadingPhoto && <span className="field-hint">Uploading photo...</span>}
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="Item preview"
                    className="photo-preview"
                    style={{ marginTop: 8 }}
                  />
                )}
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="post-description">Description</label>
            <textarea
              id="post-description"
              className="textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isResource
                  ? 'Describe condition, pickup flexibility, and anything helpful...'
                  : 'Explain what you need and how it will help...'
              }
              required
            />
          </div>

          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || uploadingPhoto}
            >
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : isResource ? 'Post Resource' : 'Post Need'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
