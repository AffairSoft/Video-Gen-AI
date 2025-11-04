/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, {useState} from 'react';
import {KeyIcon, XMarkIcon} from './icons';

interface ApiKeyDialogProps {
  onContinue: () => void;
  onClose: () => void;
  onKeySubmit: (key: string) => void;
}

const ApiKeyDialog: React.FC<ApiKeyDialogProps> = ({
  onContinue,
  onClose,
  onKeySubmit,
}) => {
  const [customKey, setCustomKey] = useState('');

  const handleSubmitCustomKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (customKey.trim()) {
      onKeySubmit(customKey.trim());
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
      <div className="relative bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-2xl shadow-xl max-w-lg w-full p-8 text-center flex flex-col items-center">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
          aria-label="Close dialog">
          <XMarkIcon className="w-6 h-6" />
        </button>
        <div className="bg-indigo-600/20 p-4 rounded-full mb-6">
          <KeyIcon className="w-12 h-12 text-indigo-500 dark:text-indigo-400" />
        </div>
        <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">
          API Key Required for Veo
        </h2>
        <p className="text-gray-600 dark:text-gray-300 mb-6">
          Veo requires a billing-enabled API key. Please select a key from AI
          Studio or provide one below.
        </p>

        <button
          onClick={onContinue}
          className="w-full px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg transition-colors text-lg">
          Select API Key from AI Studio
        </button>

        <div className="my-6 flex items-center w-full">
          <div className="flex-grow border-t border-gray-300 dark:border-gray-600"></div>
          <span className="flex-shrink mx-4 text-gray-500 dark:text-gray-400 text-sm">
            OR
          </span>
          <div className="flex-grow border-t border-gray-300 dark:border-gray-600"></div>
        </div>

        <form
          onSubmit={handleSubmitCustomKey}
          className="w-full flex flex-col gap-3">
          <label
            htmlFor="custom-api-key"
            className="text-sm font-medium text-gray-700 dark:text-gray-300 text-left">
            Enter your API key
          </label>
          <input
            id="custom-api-key"
            type="password"
            value={customKey}
            onChange={(e) => setCustomKey(e.target.value)}
            placeholder="Paste your API key here"
            className="w-full px-4 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={!customKey.trim()}
            className="w-full px-6 py-3 bg-gray-600 hover:bg-gray-700 text-white font-semibold rounded-lg transition-colors disabled:bg-gray-400 dark:disabled:bg-gray-500 disabled:cursor-not-allowed">
            Generate with this Key
          </button>
        </form>
      </div>
    </div>
  );
};

export default ApiKeyDialog;
