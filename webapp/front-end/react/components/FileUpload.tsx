import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPaperclip, faFileAlt, faLink, faCheck, faCopy } from "@fortawesome/free-solid-svg-icons";
import { formatBytes } from "../utils/formatBytes";
import { IMAGE_ACCEPT, VIDEO_ACCEPT, isVideoFile } from "../utils/visionMedia";

interface FileUploadProps {
  mode: string;
  url: string;
  uploadedFilename: string | null;
  audioFileTranscript: string | null;
  audioFileSize: number | null;
  ragFileUploaded: boolean;
  ragFileSize: number | null;
  visionImage: File | null;
  videoEnabled: boolean;
  copyIcon: string;
  onTranscribeAudio: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onFileUploadVision: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onFileUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onCopyText: () => void;
}

export default function FileUpload({
  mode,
  url,
  uploadedFilename,
  audioFileTranscript,
  audioFileSize,
  ragFileUploaded,
  ragFileSize,
  visionImage,
  videoEnabled,
  copyIcon,
  onTranscribeAudio,
  onFileUploadVision,
  onFileUpload,
  onCopyText,
}: FileUploadProps) {
  return (
    <>
      {mode === "Audio" && !url && (
        <div className="file-input-wrapper">
          <FontAwesomeIcon icon={faPaperclip} className="fa-lg text-bs-primary ml-3 mr-1" /> Add
          audio file
          <input type="file" className="file-input" onChange={onTranscribeAudio} />
        </div>
      )}

      {mode === "Audio" && audioFileTranscript && (
        <div className="flex items-center">
          <div>
            <FontAwesomeIcon icon={faFileAlt} className="fa-lg text-bs-primary ml-3" />
          </div>
          <div className="file-name ml-2">{uploadedFilename}</div>
          <div className="ml-2">{"\u2022"}</div>
          <div className="ml-2">{formatBytes(audioFileSize || 0)}</div>
        </div>
      )}

      {mode === "Vision" && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 mb-3">
          <div className="file-input-wrapper shrink-0 whitespace-nowrap">
            <FontAwesomeIcon icon={faPaperclip} className="fa-lg text-bs-primary" />
            <span>{videoEnabled ? "Add image or video" : "Add image"}</span>
            <input
              type="file"
              name="image"
              className="file-input"
              accept={videoEnabled ? `${IMAGE_ACCEPT},${VIDEO_ACCEPT}` : IMAGE_ACCEPT}
              onChange={onFileUploadVision}
            />
          </div>
          {!visionImage && <span className="vision-paste-hint ml-2">or paste from clipboard</span>}
          {visionImage && (
            <div className="flex min-w-0 flex-1 basis-48 items-center gap-2 overflow-hidden">
              <FontAwesomeIcon icon={faFileAlt} className="fa-lg text-bs-primary shrink-0" />
              <div className="file-name min-w-0 truncate" title={visionImage.name}>
                {visionImage.name}
              </div>
              <span className="shrink-0" aria-hidden="true">
                {"\u2022"}
              </span>
              <span className="shrink-0 whitespace-nowrap">{formatBytes(visionImage.size)}</span>
            </div>
          )}
          {videoEnabled && (
            <span className="vision-paste-hint basis-full px-3">
              Videos: up to 2 minutes / 50 MB. Visuals only; brief events may be missed.
            </span>
          )}
          {visionImage && isVideoFile(visionImage) && !videoEnabled && (
            <span className="basis-full px-3" role="alert">
              Select Qwen3 VL 8B Instruct AWQ to analyze this video.
            </span>
          )}
        </div>
      )}

      {mode === "RAG" && (
        <div className="flex items-center mb-3">
          <div className="file-input-wrapper">
            <FontAwesomeIcon icon={faPaperclip} className="fa-lg text-bs-primary ml-3 mr-1" /> Add
            content
            <input type="file" className="file-input" onChange={onFileUpload} />
          </div>
          {ragFileUploaded && (
            <div className="flex items-center">
              <div>
                <FontAwesomeIcon icon={faFileAlt} className="fa-lg text-bs-primary ml-3" />
              </div>
              <div className="file-name ml-2">{uploadedFilename}</div>
              <div className="ml-2">{"\u2022"}</div>
              <div className="ml-2">{formatBytes(ragFileSize || 0)}</div>
            </div>
          )}
        </div>
      )}

      {url && !audioFileTranscript && (
        <div className="flex items-center">
          <div>
            <FontAwesomeIcon icon={faLink} className="fa-lg text-bs-primary ml-3" />
          </div>
          <div className="text-bs-info ml-2">{url}</div>
        </div>
      )}

      {mode === "Audio" && audioFileTranscript && (
        <div className="transcript-container">
          <div id="transcript" className="relative">
            <div id="copy-icon" className="hover-target hidden" onClick={onCopyText}>
              <FontAwesomeIcon
                icon={copyIcon === "check" ? faCheck : faCopy}
                className="fa-lg ml-3"
              />
            </div>
            {audioFileTranscript}
          </div>
        </div>
      )}
    </>
  );
}
