/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import {Video} from '@google/genai';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AspectRatio,
  GenerateVideoParams,
  GenerationMode,
  ImageFile,
  Resolution,
  VeoModel,
  VideoFile,
} from '../types';
import {
  FilmIcon,
  ImageIcon,
  PromptBuilderIcon,
  XMarkIcon,
} from './icons';
import MediaPreviewModal from './MediaPreviewModal';

const fileToBase64 = <T extends {file: File; base64: string}>(
  file: File,
): Promise<T> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      if (base64) {
        resolve({file, base64} as T);
      } else {
        reject(new Error('Failed to read file as base64.'));
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
};
const fileToImageFile = (file: File): Promise<ImageFile> =>
  fileToBase64<ImageFile>(file);
const fileToVideoFile = (file: File): Promise<VideoFile> =>
  fileToBase64<VideoFile>(file);

const extractVideoFrame = (file: File): Promise<File> => {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const videoUrl = URL.createObjectURL(file);
    video.src = videoUrl;
    video.muted = true;
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';

    const cleanup = () => {
      URL.revokeObjectURL(videoUrl);
      video.remove();
    };

    video.onloadeddata = () => {
      video.currentTime = 0.1;
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup();
          return reject(new Error('Could not get canvas context.'));
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              cleanup();
              return reject(new Error('Canvas to Blob conversion failed.'));
            }
            const frameFile = new File([blob], 'frame.jpg', {
              type: 'image/jpeg',
            });
            cleanup();
            resolve(frameFile);
          },
          'image/jpeg',
          0.95,
        );
      } catch (e) {
        cleanup();
        reject(e);
      }
    };

    video.onerror = (e) => {
      cleanup();
      reject(new Error(`Video loading error: ${e}`));
    };

    video.play().catch(() => {
      // Playback failed (e.g., autoplay blocked), but onloadeddata might still fire.
    });
  });
};

interface PromptFormProps {
  onGenerate: (params: GenerateVideoParams) => void;
  initialValues?: GenerateVideoParams | null;
  onValidityChange: (disabled: boolean, tooltip: string) => void;
}

const initialBuilderState = {
  duration: '8',
  subject: 'A man in a blue jacket.',
  animation:
    'Start with a close-up of his eyes and smile, then slowly zoom out to show the full portrait. Add a slight parallax effect.',
  textOverlay:
    'In the lower third of the screen, smoothly animated text appears: first "Имя Фамилия", and a second later under it — "Профессионал своего дела".',
  style: 'Cinematic style, with smooth animation.',
  audio: 'Calm, inspiring corporate music.',
};

type BuilderState = typeof initialBuilderState;

const constructPromptFromBuilder = (
  builderState: BuilderState,
  hasReference: boolean,
) => {
  const parts = [];
  const {duration, subject, animation, textOverlay, style, audio} =
    builderState;

  const clean = (str: string) => str.trim().replace(/\.$/, '');

  if (duration) parts.push(`Create a ${duration}-second video.`);
  if (subject)
    parts.push(
      `The video is about ${clean(subject)}${
        hasReference ? ' based on the provided media' : ''
      }.`,
    );
  if (animation)
    parts.push(`It should have the following animation: ${clean(animation)}.`);
  if (textOverlay)
    parts.push(`Include this text overlay: ${clean(textOverlay)}.`);
  if (style) parts.push(`The style should be: ${clean(style)}.`);
  if (audio)
    parts.push(`The video should have background audio of: ${clean(audio)}.`);

  return parts.join(' ');
};

const PromptForm: React.FC<PromptFormProps> = ({
  onGenerate,
  initialValues,
  onValidityChange,
}) => {
  const [prompt, setPrompt] = useState(
    initialValues?.prompt ??
      constructPromptFromBuilder(initialBuilderState, false),
  );
  const [model, setModel] = useState<VeoModel>(
    initialValues?.model ?? VeoModel.VEO_FAST,
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    initialValues?.aspectRatio ?? AspectRatio.LANDSCAPE,
  );
  const [resolution, setResolution] = useState<Resolution>(
    initialValues?.resolution ?? Resolution.P720,
  );
  const [generationMode, setGenerationMode] = useState<GenerationMode>(
    initialValues?.mode ?? GenerationMode.TEXT_TO_VIDEO,
  );
  const [referenceImages, setReferenceImages] = useState<ImageFile[]>(
    initialValues?.referenceImages ?? [],
  );
  const [inputVideoObject, setInputVideoObject] = useState<Video | null>(
    initialValues?.inputVideoObject ?? null,
  );
  const [isModelLocked, setIsModelLocked] = useState(false);

  // State for separate image and video references
  const [referenceImage, setReferenceImage] = useState<ImageFile | null>(null);
  const [referenceVideo, setReferenceVideo] = useState<VideoFile | null>(null); // For UI preview
  const [videoReferenceFrame, setVideoReferenceFrame] =
    useState<ImageFile | null>(null); // For API payload

  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // State for Prompt Builder
  const [isBuilderOpen, setIsBuilderOpen] = useState(false); // Closed by default
  const [builderState, setBuilderState] =
    useState<BuilderState>(initialBuilderState);

  // State for Media Preview Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMedia, setModalMedia] = useState<ImageFile | VideoFile | null>(
    null,
  );

  const handlePreviewClick = (media: ImageFile | VideoFile) => {
    setModalMedia(media);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setModalMedia(null);
  };

  const handleBuilderChange = (
    field: keyof BuilderState,
    value: string,
  ) => {
    const newState = {...builderState, [field]: value};
    setBuilderState(newState);
    if (isBuilderOpen) {
      const newPrompt = constructPromptFromBuilder(
        newState,
        !!(referenceImage || videoReferenceFrame),
      );
      setPrompt(newPrompt);
    }
  };

  // Effect to populate form when retrying or extending
  useEffect(() => {
    if (initialValues) {
      setPrompt(initialValues.prompt ?? '');
      setModel(initialValues.model ?? VeoModel.VEO_FAST);
      setAspectRatio(initialValues.aspectRatio ?? AspectRatio.LANDSCAPE);
      setResolution(initialValues.resolution ?? Resolution.P720);
      setGenerationMode(initialValues.mode ?? GenerationMode.TEXT_TO_VIDEO);
      setReferenceImages(initialValues.referenceImages ?? []);
      setInputVideoObject(initialValues.inputVideoObject ?? null);
      // Reset local reference previews
      setReferenceImage(null);
      setReferenceVideo(null);
      setVideoReferenceFrame(null);
    }
  }, [initialValues]);

  // Combine local references into the referenceImages array for the API
  useEffect(() => {
    const refs: ImageFile[] = [];
    if (referenceImage) refs.push(referenceImage);
    if (videoReferenceFrame) refs.push(videoReferenceFrame);
    setReferenceImages(refs);

    if (refs.length > 0) {
      setGenerationMode(GenerationMode.REFERENCES_TO_VIDEO);
    } else {
      setGenerationMode(GenerationMode.TEXT_TO_VIDEO);
    }
  }, [referenceImage, videoReferenceFrame]);

  useEffect(() => {
    // Lock model for multi-reference or extend modes
    if (
      (generationMode === GenerationMode.REFERENCES_TO_VIDEO &&
        referenceImages.length > 1) ||
      generationMode === GenerationMode.EXTEND_VIDEO
    ) {
      setIsModelLocked(true);
    } else {
      setIsModelLocked(false);
    }
  }, [generationMode, referenceImages.length]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      onGenerate({
        prompt,
        model,
        aspectRatio,
        resolution,
        mode: generationMode,
        referenceImages,
        inputVideoObject,
      });
    },
    [
      prompt,
      model,
      aspectRatio,
      resolution,
      generationMode,
      referenceImages,
      inputVideoObject,
      onGenerate,
    ],
  );

  useEffect(() => {
    let isSubmitDisabled = false;
    let tooltipText = '';

    if (
      generationMode === GenerationMode.REFERENCES_TO_VIDEO &&
      referenceImages.length === 0
    ) {
      isSubmitDisabled = true;
      tooltipText = 'Please add a reference image or video.';
    } else if (!prompt.trim()) {
      isSubmitDisabled = true;
      tooltipText = 'Please enter a prompt.';
    }

    onValidityChange(isSubmitDisabled, tooltipText);
  }, [generationMode, prompt, referenceImages, onValidityChange]);

  const handleImageSelect = async (file: File) => {
    try {
      const imageFile = await fileToImageFile(file);
      setReferenceImage(imageFile);
    } catch (error) {
      console.error('Error processing image file:', error);
      alert('There was an error processing your image.');
    }
  };

  const handleVideoSelect = async (file: File) => {
    try {
      const videoFile = await fileToVideoFile(file);
      setReferenceVideo(videoFile); // For preview
      const frame = await extractVideoFrame(file);
      const imageFrameFile = await fileToImageFile(frame);
      setVideoReferenceFrame(imageFrameFile); // For API
    } catch (error) {
      console.error('Error processing video file:', error);
      alert('There was an error processing your video.');
    }
  };

  const handleImageRemove = () => {
    setReferenceImage(null);
  };

  const handleVideoRemove = () => {
    setReferenceVideo(null);
    setVideoReferenceFrame(null);
  };

  const onImageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingImage(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      handleImageSelect(file);
    } else if (file) {
      alert('Please drop an image file here.');
    }
  };
  const onVideoDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingVideo(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('video/')) {
      handleVideoSelect(file);
    } else if (file) {
      alert('Please drop a video file here.');
    }
  };

  const onImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      handleImageSelect(file);
    } else if (file) {
      alert('Please select an image file.');
    }
  };

  const onVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('video/')) {
      handleVideoSelect(file);
    } else if (file) {
      alert('Please select a video file.');
    }
  };

  const BuilderInputRow: React.FC<{
    label: string;
    field: keyof typeof builderState;
    placeholder: string;
    isTextarea?: boolean;
    className?: string;
  }> = ({label, field, placeholder, isTextarea, className}) => (
    <div className={className}>
      <label className="text-xs block mb-1.5 font-medium text-gray-400">
        {label}
      </label>
      {isTextarea ? (
        <textarea
          value={builderState[field]}
          onChange={(e) => handleBuilderChange(field, e.target.value)}
          placeholder={placeholder}
          className="w-full bg-gray-900 text-white border border-gray-600 rounded-lg p-2.5 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
          rows={3}
        />
      ) : (
        <input
          type="text"
          value={builderState[field]}
          onChange={(e) => handleBuilderChange(field, e.target.value)}
          placeholder={placeholder}
          className="w-full bg-gray-900 text-white border border-gray-600 rounded-lg p-2.5 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
        />
      )}
    </div>
  );

  return (
    <div className="w-full">
      <form id="prompt-form" onSubmit={handleSubmit} className="w-full">
        <div className="mb-4">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Type in the prompt box to start"
            className="w-full h-36 p-4 text-base bg-gray-900 text-white placeholder:text-gray-400 border-2 border-indigo-500/30 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
            rows={4}
          />
        </div>

        <div className="bg-gray-900 rounded-xl p-4 mb-4">
          <div className="flex flex-col md:flex-row gap-4">
            {/* Image Uploader */}
            {referenceImage ? (
              <div className="relative w-full md:w-1/2 h-28 group">
                <button
                  type="button"
                  onClick={() => handlePreviewClick(referenceImage)}
                  className="w-full h-full rounded-lg overflow-hidden focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-gray-900"
                  aria-label="Preview image">
                  <img
                    src={URL.createObjectURL(referenceImage.file)}
                    alt="Image Reference"
                    className="w-full h-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  onClick={handleImageRemove}
                  className="absolute top-1 right-1 w-6 h-6 bg-black/60 hover:bg-black/80 rounded-full flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="Remove image reference">
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingImage(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingImage(false);
                }}
                onDrop={onImageDrop}
                onClick={() => imageInputRef.current?.click()}
                className={`relative w-full md:w-1/2 min-h-[112px] h-28 flex items-center justify-center transition-colors border-2 border-dashed border-gray-600 rounded-lg cursor-pointer hover:border-indigo-500 hover:bg-gray-800 ${
                  isDraggingImage ? 'bg-gray-700 border-indigo-500' : ''
                }`}>
                <div className="text-center">
                  <ImageIcon className="w-8 h-8 mx-auto text-gray-500 mb-2" />
                  <p className="font-semibold text-gray-300">
                    Add Image Reference
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    Drag & drop or click
                  </p>
                </div>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={onImageFileChange}
                  className="hidden"
                />
              </div>
            )}

            {/* Video Uploader */}
            {referenceVideo ? (
              <div className="relative w-full md:w-1/2 h-28 group">
                <button
                  type="button"
                  onClick={() => handlePreviewClick(referenceVideo)}
                  className="w-full h-full rounded-lg overflow-hidden focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-gray-900"
                  aria-label="Preview video">
                  <video
                    src={URL.createObjectURL(referenceVideo.file)}
                    muted
                    loop
                    autoPlay
                    playsInline
                    className="w-full h-full object-cover"
                  />
                </button>
                <button
                  type="button"
                  onClick={handleVideoRemove}
                  className="absolute top-1 right-1 w-6 h-6 bg-black/60 hover:bg-black/80 rounded-full flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  aria-label="Remove video reference">
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingVideo(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setIsDraggingVideo(false);
                }}
                onDrop={onVideoDrop}
                onClick={() => videoInputRef.current?.click()}
                className={`relative w-full md:w-1/2 min-h-[112px] h-28 flex items-center justify-center transition-colors border-2 border-dashed border-gray-600 rounded-lg cursor-pointer hover:border-indigo-500 hover:bg-gray-800 ${
                  isDraggingVideo ? 'bg-gray-700 border-indigo-500' : ''
                }`}>
                <div className="text-center">
                  <FilmIcon className="w-8 h-8 mx-auto text-gray-500 mb-2" />
                  <p className="font-semibold text-gray-300">
                    Add Video Reference
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    Drag & drop or click
                  </p>
                </div>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  onChange={onVideoFileChange}
                  className="hidden"
                />
              </div>
            )}
          </div>
        </div>

        <div className="min-h-[100px] flex flex-col justify-between">
          <div>
            <button
              type="button"
              onClick={() => setIsBuilderOpen((o) => !o)}
              className="flex items-center gap-3 text-lg font-medium text-indigo-400 hover:text-indigo-300 transition-colors py-2">
              <PromptBuilderIcon className="w-6 h-6" />
              <span>
                {isBuilderOpen ? 'Close Prompt Builder' : 'Open Prompt Builder'}
              </span>
            </button>
          </div>
          <p className="text-xs text-gray-500 text-center mt-auto">
            Veo is a paid-only model. You will be charged on your Cloud project.
            See{' '}
            <a
              href="https://ai.google.dev/gemini-api/docs/pricing#veo-3"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-400 hover:underline">
              pricing details
            </a>
            .
          </p>
        </div>

        {isBuilderOpen && (
          <div className="my-3 p-4 bg-gray-800 rounded-xl border border-gray-700 shadow-lg animate-fade-in">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <BuilderInputRow
                label="Subject"
                field="subject"
                placeholder="Describe the subject and what you want them to do..."
                isTextarea
                className="md:col-span-2"
              />
              <BuilderInputRow
                label="Animation / Camera"
                field="animation"
                placeholder="e.g., Slow zoom out, tracking shot"
                isTextarea
                className="md:col-span-2"
              />
              <BuilderInputRow
                label="Text Overlay"
                field="textOverlay"
                placeholder="e.g., 'Hello World' appears in the center"
                isTextarea
                className="md:col-span-2"
              />
              <BuilderInputRow
                label="Style"
                field="style"
                placeholder="e.g., Cinematic, 8-bit, watercolor"
              />
              <BuilderInputRow
                label="Audio"
                field="audio"
                placeholder="e.g., Upbeat electronic music"
              />
              <div>
                <label className="text-xs block mb-1.5 font-medium text-gray-400">
                  Duration (seconds)
                </label>
                <input
                  type="number"
                  value={builderState.duration}
                  onChange={(e) =>
                    handleBuilderChange('duration', e.target.value)
                  }
                  placeholder="e.g., 8"
                  className="w-full bg-gray-900 text-white border border-gray-600 rounded-lg p-2.5 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
                />
              </div>
            </div>
            <p className="text-xs text-gray-500 text-center mt-4 px-4">
              Note: Complex features like audio and animated text are passed to
              the model as instructions and may not always be rendered
              perfectly.
            </p>
          </div>
        )}
      </form>
      {isModalOpen && (
        <MediaPreviewModal media={modalMedia} onClose={handleCloseModal} />
      )}
    </div>
  );
};

export default PromptForm;