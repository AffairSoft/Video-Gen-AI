/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React from 'react';
import {ImageFile, VideoFile} from '../types';
import {XMarkIcon} from './icons';

interface MediaPreviewModalProps {
  media: ImageFile | VideoFile | null;
  onClose: () => void;
}

const MediaPreviewModal: React.FC<MediaPreviewModalProps> = ({
  media,
  onClose,
}) => {
  if (!media) return null;

  const isImage = media.file.type.startsWith('image/');

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 animate-fade-in"
      onClick={onClose}
      aria-modal="true"
      role="dialog">
      <div
        className="relative bg-gray-900 border border-gray-700 rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()} // Prevent closing when clicking inside
      >
        <div className="flex-shrink-0 p-2 text-right">
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
            aria-label="Close preview">
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="flex-grow p-4 pt-0 overflow-hidden flex items-center justify-center">
          {isImage ? (
            <img
              src={URL.createObjectURL(media.file)}
              alt="Preview"
              className="max-w-full max-h-full object-contain"
            />
          ) : (
            <video
              src={URL.createObjectURL(media.file)}
              controls
              autoPlay
              className="max-w-full max-h-full object-contain"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default MediaPreviewModal;