/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import {Video} from '@google/genai';
import React, {useCallback, useEffect, useState} from 'react';
import ApiKeyDialog from './components/ApiKeyDialog';
import {CurvedArrowDownIcon, SparklesIcon} from './components/icons';
import LoadingIndicator from './components/LoadingIndicator';
import PromptForm from './components/PromptForm';
import ThemeSwitcher from './components/ThemeSwitcher';
import VideoResult from './components/VideoResult';
import {generateVideo} from './services/geminiService';
import {
  AppState,
  GenerateVideoParams,
  GenerationMode,
  Resolution,
  Theme,
  VideoFile,
} from './types';

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastConfig, setLastConfig] = useState<GenerateVideoParams | null>(
    null,
  );
  const [lastVideoObject, setLastVideoObject] = useState<Video | null>(null);
  const [lastVideoBlob, setLastVideoBlob] = useState<Blob | null>(null);
  const [showApiKeyDialog, setShowApiKeyDialog] = useState(false);
  const [isGenerateDisabled, setIsGenerateDisabled] = useState(true);
  const [generateTooltip, setGenerateTooltip] = useState('');
  const [theme, setTheme] = useState<Theme>(Theme.DARK);
  const [initialFormValues, setInitialFormValues] =
    useState<GenerateVideoParams | null>(null);
  // State to hold generation parameters while user is selecting an API key.
  const [pendingGenerationParams, setPendingGenerationParams] =
    useState<GenerateVideoParams | null>(null);
  const [customApiKey, setCustomApiKey] = useState<string | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme') as Theme | null;
    const prefersDark = window.matchMedia(
      '(prefers-color-scheme: dark)',
    ).matches;
    const initialTheme = savedTheme ?? (prefersDark ? Theme.DARK : Theme.LIGHT);
    setTheme(initialTheme);
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;
    const body = window.document.body;

    if (theme === Theme.DARK) {
      root.classList.add('dark');
      body.classList.add('bg-black', 'text-gray-200');
      body.classList.remove('bg-white', 'text-gray-800');
    } else {
      root.classList.remove('dark');
      body.classList.add('bg-white', 'text-gray-800');
      body.classList.remove('bg-black', 'text-gray-200');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const showStatusError = (message: string) => {
    setErrorMessage(message);
    setAppState(AppState.ERROR);
  };

  /**
   * Contains the core logic for running a video generation request.
   * It sets loading states, calls the service, and handles success or error responses.
   */
  const runGeneration = useCallback(
    async (params: GenerateVideoParams, apiKey?: string | null) => {
      setAppState(AppState.LOADING);
      setErrorMessage(null);
      setLastConfig(params);
      // Reset initial form values for the next fresh start
      setInitialFormValues(null);

      try {
        const {objectUrl, blob, video} = await generateVideo(params, apiKey);
        setVideoUrl(objectUrl);
        setLastVideoBlob(blob);
        setLastVideoObject(video);
        setAppState(AppState.SUCCESS);
      } catch (error) {
        console.error('Video generation failed:', error);
        const errorMessage =
          error instanceof Error ? error.message : 'An unknown error occurred.';

        let userFriendlyMessage = `Video generation failed: ${errorMessage}`;
        let shouldOpenDialog = false;

        if (typeof errorMessage === 'string') {
          if (errorMessage.includes('Requested entity was not found.')) {
            userFriendlyMessage =
              'Model not found. This can be caused by an invalid API key or permission issues. Please check your API key.';
            shouldOpenDialog = true;
          } else if (
            errorMessage.includes('API_KEY_INVALID') ||
            errorMessage.includes('API key not valid') ||
            errorMessage.toLowerCase().includes('permission denied')
          ) {
            userFriendlyMessage =
              'Your API key is invalid or lacks permissions. Please select a valid, billing-enabled API key.';
            shouldOpenDialog = true;
          }
        }

        if (shouldOpenDialog) {
          // Clear invalid custom key to force re-entry
          setCustomApiKey(null);
          // Store params so we can retry after user selects a new key
          setPendingGenerationParams(params);
          setShowApiKeyDialog(true);
        }

        setErrorMessage(userFriendlyMessage);
        setAppState(AppState.ERROR);
      }
    },
    [],
  );

  /**
   * The entry point for starting a generation. It first checks for a valid API key.
   * If a key is missing, it shows the dialog and defers generation.
   * If a key exists, it proceeds with the generation immediately.
   */
  const handleGenerate = useCallback(
    async (params: GenerateVideoParams) => {
      if (customApiKey) {
        runGeneration(params, customApiKey);
        return;
      }

      if (window.aistudio) {
        try {
          if (!(await window.aistudio.hasSelectedApiKey())) {
            // No key found, store params and show dialog.
            setPendingGenerationParams(params);
            setShowApiKeyDialog(true);
            return;
          }
        } catch (error) {
          console.warn(
            'aistudio.hasSelectedApiKey check failed, assuming no key selected.',
            error,
          );
          setPendingGenerationParams(params);
          setShowApiKeyDialog(true);
          return;
        }
      }
      // Key found, proceed with generation.
      runGeneration(params);
    },
    [runGeneration, customApiKey],
  );

  const handleRetry = useCallback(() => {
    if (lastConfig) {
      runGeneration(lastConfig, customApiKey);
    }
  }, [lastConfig, runGeneration, customApiKey]);

  /**
   * Called when the user clicks "Continue" in the API key dialog.
   * After the user selects a key, it automatically triggers any pending generation request.
   */
  const handleApiKeyDialogContinue = async () => {
    setShowApiKeyDialog(false);
    setCustomApiKey(null); // Clear custom key if user opts for AI Studio
    if (window.aistudio) {
      await window.aistudio.openSelectKey();
      // After user selects a key, if there was a pending generation, run it.
      // This makes the flow seamless.
      if (pendingGenerationParams) {
        runGeneration(pendingGenerationParams);
        setPendingGenerationParams(null); // Clear pending state
      }
    }
  };

  const handleApiKeyDialogClose = () => {
    setShowApiKeyDialog(false);
    setPendingGenerationParams(null); // Cancel pending generation
  };

  const handleApiKeySubmit = (key: string) => {
    setCustomApiKey(key);
    setShowApiKeyDialog(false);
    if (pendingGenerationParams) {
      runGeneration(pendingGenerationParams, key);
      setPendingGenerationParams(null);
    }
  };

  const handleNewVideo = useCallback(() => {
    setAppState(AppState.IDLE);
    setVideoUrl(null);
    setErrorMessage(null);
    setLastConfig(null);
    setLastVideoObject(null);
    setLastVideoBlob(null);
    setInitialFormValues(null); // Clear the form state
    setPendingGenerationParams(null); // Also clear any pending generations
  }, []);

  const handleTryAgainFromError = useCallback(() => {
    if (lastConfig) {
      setInitialFormValues(lastConfig);
      setAppState(AppState.IDLE);
      setErrorMessage(null);
    } else {
      // Fallback to a fresh start if there's no last config
      handleNewVideo();
    }
  }, [lastConfig, handleNewVideo]);

  const handleExtend = useCallback(async () => {
    if (lastConfig && lastVideoBlob && lastVideoObject) {
      try {
        const file = new File([lastVideoBlob], 'last_video.mp4', {
          type: lastVideoBlob.type,
        });
        const videoFile: VideoFile = {file, base64: ''};

        setInitialFormValues({
          ...lastConfig, // Carry over model, aspect ratio
          mode: GenerationMode.EXTEND_VIDEO,
          prompt: '', // Start with a blank prompt
          inputVideo: videoFile, // for preview in the form
          inputVideoObject: lastVideoObject, // for the API call
          resolution: Resolution.P720, // Extend requires 720p
          // Reset other media types
          startFrame: null,
          endFrame: null,
          referenceImages: [],
          styleImage: null,
          isLooping: false,
        });

        setAppState(AppState.IDLE);
        setVideoUrl(null);
        setErrorMessage(null);
      } catch (error) {
        console.error('Failed to process video for extension:', error);
        const message =
          error instanceof Error ? error.message : 'An unknown error occurred.';
        showStatusError(`Failed to prepare video for extension: ${message}`);
      }
    }
  }, [lastConfig, lastVideoBlob, lastVideoObject]);

  const renderError = (message: string) => (
    <div className="text-center bg-red-100 dark:bg-red-900/20 border border-red-300 dark:border-red-500 p-8 rounded-lg">
      <h2 className="text-2xl font-bold text-red-600 dark:text-red-400 mb-4">Error</h2>
      <p className="text-red-700 dark:text-red-300">{message}</p>
      <button
        onClick={handleTryAgainFromError}
        className="mt-6 px-6 py-2 bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors text-white">
        Try Again
      </button>
    </div>
  );

  return (
    <div className="h-screen flex flex-col">
      {showApiKeyDialog && (
        <ApiKeyDialog
          onContinue={handleApiKeyDialogContinue}
          onClose={handleApiKeyDialogClose}
          onKeySubmit={handleApiKeySubmit}
        />
      )}
      <header className="py-6 flex justify-between items-center px-8 relative z-10 shrink-0">
        <div className="w-48"></div>{' '}
        {/* Spacer to help center the title */}
        <div className="w-64 h-3 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 rounded-full" />
        <div className="w-48 flex justify-end items-center gap-4">
          {appState === AppState.IDLE && (
            <div className="relative group">
              <button
                type="submit"
                form="prompt-form"
                disabled={isGenerateDisabled}
                className="flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors disabled:bg-gray-400 dark:disabled:bg-gray-600 disabled:cursor-not-allowed">
                <SparklesIcon className="w-5 h-5" />
                Generate
              </button>
              {isGenerateDisabled && generateTooltip && (
                <div
                  role="tooltip"
                  className="absolute top-full right-0 mt-2 w-max max-w-xs px-3 py-1.5 bg-gray-800 dark:bg-gray-900 border border-gray-600 dark:border-gray-700 text-white text-sm rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                  {generateTooltip}
                </div>
              )}
            </div>
          )}
          <ThemeSwitcher theme={theme} setTheme={setTheme} />
        </div>
      </header>
      <main className="w-full max-w-4xl mx-auto flex-grow flex flex-col p-4 overflow-y-auto">
        {appState === AppState.IDLE ? (
          <PromptForm
            onGenerate={handleGenerate}
            initialValues={initialFormValues}
            onValidityChange={(disabled, tooltip) => {
              setIsGenerateDisabled(disabled);
              setGenerateTooltip(tooltip);
            }}
          />
        ) : (
          <div className="flex-grow flex items-center justify-center">
            {appState === AppState.LOADING && <LoadingIndicator />}
            {appState === AppState.SUCCESS && videoUrl && (
              <VideoResult
                videoUrl={videoUrl}
                onRetry={handleRetry}
                onNewVideo={handleNewVideo}
                onExtend={handleExtend}
                canExtend={lastConfig?.resolution === Resolution.P720}
              />
            )}
            {appState === AppState.SUCCESS &&
              !videoUrl &&
              renderError(
                'Video generated, but URL is missing. Please try again.',
              )}
            {appState === AppState.ERROR &&
              errorMessage &&
              renderError(errorMessage)}
          </div>
        )}
      </main>
    </div>
  );
};

export default App;