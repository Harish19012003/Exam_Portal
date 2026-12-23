import { apiClient } from './client';

const unwrap = (response) => response.data?.data ?? response.data;

export const FEEDBACK_STATUS = [
  { value: 'new', label: 'New', tone: 'blue' },
  { value: 'in_review', label: 'In review', tone: 'violet' },
  { value: 'planned', label: 'Planned', tone: 'slate' },
  { value: 'in_progress', label: 'In progress', tone: 'amber' },
  { value: 'resolved', label: 'Resolved', tone: 'green' },
  { value: 'wont_do', label: "Won't do", tone: 'gray' },
];

export const FEEDBACK_PRIORITY = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical', bugOnly: true },
];

export const statusMeta = (value) => FEEDBACK_STATUS.find((s) => s.value === value) || FEEDBACK_STATUS[0];
export const priorityLabel = (value) => FEEDBACK_PRIORITY.find((p) => p.value === value)?.label || 'Medium';

export const MAX_FEEDBACK_ATTACHMENTS = 5;
export const FEEDBACK_ACCEPT = 'image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt';

const MAX_IMAGE_DOC_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const formatFileSize = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

/** Upload one image, video, or document directly to Cloudinary using a short-lived signature. */
export const uploadFeedbackAttachment = async (file, { onProgress } = {}) => {
  if (!file) throw new Error('No file selected');
  const isVideo = String(file.type || '').startsWith('video/');
  const limit = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_DOC_BYTES;
  if (file.size > limit) {
    throw new Error(isVideo ? 'Videos must be 50 MB or smaller.' : 'Images and documents must be 10 MB or smaller.');
  }
  const sig = unwrap(await apiClient.post('/feedback/upload-signature'));
  const body = new FormData();
  body.append('file', file);
  body.append('api_key', sig.api_key);
  body.append('timestamp', String(sig.timestamp));
  body.append('signature', sig.signature);
  body.append('folder', sig.folder);

  const data = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloud_name)}/auto/upload`);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      let parsed = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = {};
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
        resolve(parsed);
      } else {
        reject(new Error(parsed?.error?.message || 'Upload failed. Please try again.'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading. Please try again.'));
    xhr.send(body);
  });

  return {
    url: data.secure_url,
    public_id: data.public_id,
    resource_type: data.resource_type || 'raw',
    name: file.name || 'attachment',
    mime: file.type || '',
    size: file.size || 0,
  };
};

export const createFeedback = async (payload) => unwrap(await apiClient.post('/feedback', payload));
export const listMyFeedback = async () => unwrap(await apiClient.get('/feedback/mine')) || [];
export const listAllFeedback = async () => unwrap(await apiClient.get('/feedback')) || [];
export const updateFeedback = async (id, patch) =>
  unwrap(await apiClient.patch(`/feedback/${encodeURIComponent(id)}`, patch));
export const bulkUpdateFeedbackStatus = async (ids, status) =>
  unwrap(await apiClient.patch('/feedback/bulk', { ids, status })) || [];
export const deleteFeedback = async (id) => unwrap(await apiClient.delete(`/feedback/${encodeURIComponent(id)}`));
