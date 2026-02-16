/**
 * Screen Recorder App - Main Controller
 * Coordinates all modules and handles UI interactions
 */
class App {
    constructor() {
        // Modules
        this.capture = new Capture();
        this.audioMixer = new AudioMixer();
        this.compositor = null;
        this.recorder = new Recorder();
        this.trimmer = null;
        this.exporter = new Exporter();

        // State
        this.recordedBlob = null;
        this.isWebcamEnabled = true;
        this.isSystemAudioEnabled = true;
        this.selectedMicId = null;
        this.selectedWebcamId = null;
        this.webcamSize = 150;

        // Timer
        this.timerInterval = null;
        this.micLevelInterval = null;

        // Initialize
        this.init();
    }

    /**
     * Initialize the application
     */
    async init() {
        this.cacheElements();
        this.bindEvents();
        await this.populateDevices();

        // Start mic level monitoring
        this.startMicLevelMonitor();

        console.log('Screen Recorder initialized');
    }

    /**
     * Cache DOM elements
     */
    cacheElements() {
        // Screens
        this.screens = {
            setup: document.getElementById('setup-screen'),
            recording: document.getElementById('recording-screen'),
            trim: document.getElementById('trim-screen'),
            export: document.getElementById('export-screen')
        };

        // Setup screen elements
        this.elements = {
            selectScreenBtn: document.getElementById('select-screen-btn'),
            screenPreviewContainer: document.getElementById('screen-preview-container'),
            screenPreview: document.getElementById('screen-preview'),
            webcamToggle: document.getElementById('webcam-toggle'),
            webcamSettings: document.getElementById('webcam-settings'),
            webcamSelect: document.getElementById('webcam-select'),
            webcamSize: document.getElementById('webcam-size'),
            webcamPreviewCircle: document.getElementById('webcam-preview-circle'),
            webcamPreview: document.getElementById('webcam-preview'),
            micSelect: document.getElementById('mic-select'),
            micLevel: document.getElementById('mic-level'),
            systemAudioToggle: document.getElementById('system-audio-toggle'),
            startRecordingBtn: document.getElementById('start-recording-btn'),

            // Recording screen elements
            compositeCanvas: document.getElementById('composite-canvas'),
            recordingPreviewContainer: document.getElementById('recording-preview-container'),
            recordingScreenPreview: document.getElementById('recording-screen-preview'),
            draggableWebcam: document.getElementById('draggable-webcam'),
            recordingWebcamPreview: document.getElementById('recording-webcam-preview'),
            floatingControls: document.getElementById('floating-controls'),
            recordingIndicator: document.getElementById('recording-indicator'),
            recordingTime: document.getElementById('recording-time'),
            pauseBtn: document.getElementById('pause-btn'),
            stopBtn: document.getElementById('stop-btn'),

            // Trim screen elements
            trimVideo: document.getElementById('trim-video'),
            timeline: document.getElementById('timeline'),
            trimPlayBtn: document.getElementById('trim-play-btn'),
            splitBtn: document.getElementById('split-btn'),
            clearCutsBtn: document.getElementById('clear-cuts-btn'),
            skipTrimBtn: document.getElementById('skip-trim-btn'),
            applyTrimBtn: document.getElementById('apply-trim-btn'),

            // Export screen elements
            exportStatus: document.getElementById('export-status'),
            exportProgressFill: document.getElementById('export-progress-fill'),
            exportProgressText: document.getElementById('export-progress-text'),
            exportComplete: document.getElementById('export-complete'),
            exportFileInfo: document.getElementById('export-file-info'),
            downloadBtn: document.getElementById('download-btn'),
            newRecordingBtn: document.getElementById('new-recording-btn')
        };
    }

    /**
     * Bind event listeners
     */
    bindEvents() {
        // Setup screen
        this.elements.selectScreenBtn.addEventListener('click', () => this.selectScreen());
        this.elements.webcamToggle.addEventListener('change', (e) => this.toggleWebcam(e.target.checked));
        this.elements.webcamSelect.addEventListener('change', (e) => this.changeWebcam(e.target.value));
        this.elements.webcamSize.addEventListener('input', (e) => this.changeWebcamSize(e.target.value));
        this.elements.micSelect.addEventListener('change', (e) => this.changeMicrophone(e.target.value));
        this.elements.startRecordingBtn.addEventListener('click', () => this.startRecording());

        // Recording screen
        this.elements.pauseBtn.addEventListener('click', () => this.togglePause());
        this.elements.stopBtn.addEventListener('click', () => this.stopRecording());
        this.setupWebcamDrag();

        // Screen share ended event
        window.addEventListener('screenshare-ended', () => this.handleScreenShareEnded());

        // Trim screen
        this.elements.trimPlayBtn.addEventListener('click', () => this.toggleTrimPlayback());
        this.elements.splitBtn.addEventListener('click', () => this.addSplit());
        this.elements.clearCutsBtn.addEventListener('click', () => this.clearCuts());
        this.elements.skipTrimBtn.addEventListener('click', () => this.skipTrim());
        this.elements.applyTrimBtn.addEventListener('click', () => this.applyTrim());

        // Export screen
        this.elements.downloadBtn.addEventListener('click', () => this.downloadVideo());
        this.elements.newRecordingBtn.addEventListener('click', () => this.newRecording());

        // Video playback state
        this.elements.trimVideo.addEventListener('play', () => this.updateTrimPlayButton(true));
        this.elements.trimVideo.addEventListener('pause', () => this.updateTrimPlayButton(false));
    }

    /**
     * Populate device dropdowns
     */
    async populateDevices() {
        const devices = await this.capture.enumerateDevices();

        // Populate webcam select
        this.elements.webcamSelect.innerHTML = '';
        devices.webcams.forEach(device => {
            const option = document.createElement('option');
            option.value = device.deviceId;
            option.textContent = device.label;
            this.elements.webcamSelect.appendChild(option);
        });

        // Populate microphone select
        this.elements.micSelect.innerHTML = '';
        devices.microphones.forEach(device => {
            const option = document.createElement('option');
            option.value = device.deviceId;
            option.textContent = device.label;
            this.elements.micSelect.appendChild(option);
        });

        // Start webcam preview
        if (devices.webcams.length > 0 && this.isWebcamEnabled) {
            await this.startWebcamPreview(devices.webcams[0].deviceId);
        }

        // Start mic for level monitoring
        if (devices.microphones.length > 0) {
            await this.startMicrophoneCapture(devices.microphones[0].deviceId);
        }
    }

    /**
     * Select screen to record
     */
    async selectScreen() {
        try {
            await this.capture.startScreenCapture(this.isSystemAudioEnabled);

            // Show preview
            this.elements.screenPreview.srcObject = this.capture.screenStream;
            await this.elements.screenPreview.play();
            this.elements.screenPreviewContainer.classList.remove('hidden');
            this.elements.selectScreenBtn.style.display = 'none';

            // Enable start button
            this.elements.startRecordingBtn.disabled = false;

            // Add system audio to mixer if available
            if (this.capture.hasSystemAudio()) {
                this.audioMixer.addSystemAudioStream(this.capture.getSystemAudioStream());
            }
        } catch (error) {
            console.error('Failed to select screen:', error);
            if (error.name !== 'NotAllowedError') {
                alert('Failed to capture screen. Please try again.');
            }
        }
    }

    /**
     * Toggle webcam on/off
     */
    async toggleWebcam(enabled) {
        this.isWebcamEnabled = enabled;

        if (enabled) {
            this.elements.webcamSettings.classList.remove('disabled');
            const deviceId = this.elements.webcamSelect.value;
            if (deviceId) {
                await this.startWebcamPreview(deviceId);
            }
        } else {
            this.elements.webcamSettings.classList.add('disabled');
            this.capture.stopWebcamCapture();
            this.elements.webcamPreview.srcObject = null;
        }
    }

    /**
     * Start webcam preview
     */
    async startWebcamPreview(deviceId) {
        try {
            await this.capture.startWebcamCapture(deviceId);
            this.elements.webcamPreview.srcObject = this.capture.webcamStream;
            await this.elements.webcamPreview.play();
            this.selectedWebcamId = deviceId;
        } catch (error) {
            console.error('Failed to start webcam:', error);
        }
    }

    /**
     * Change webcam device
     */
    async changeWebcam(deviceId) {
        if (this.isWebcamEnabled && deviceId) {
            this.capture.stopWebcamCapture();
            await this.startWebcamPreview(deviceId);
        }
    }

    /**
     * Change webcam size
     */
    changeWebcamSize(size) {
        this.webcamSize = parseInt(size);
        const previewCircle = this.elements.webcamPreviewCircle;
        previewCircle.style.width = `${Math.min(size, 120)}px`;
        previewCircle.style.height = `${Math.min(size, 120)}px`;
    }

    /**
     * Start microphone capture
     */
    async startMicrophoneCapture(deviceId) {
        try {
            await this.capture.startMicrophoneCapture(deviceId);
            this.audioMixer.addMicrophoneStream(this.capture.micStream);
            this.selectedMicId = deviceId;
        } catch (error) {
            console.error('Failed to start microphone:', error);
        }
    }

    /**
     * Change microphone device
     */
    async changeMicrophone(deviceId) {
        this.capture.stopMicrophoneCapture();
        this.audioMixer.destroy();
        this.audioMixer = new AudioMixer();

        await this.startMicrophoneCapture(deviceId);

        // Re-add system audio if enabled
        if (this.capture.hasSystemAudio()) {
            this.audioMixer.addSystemAudioStream(this.capture.getSystemAudioStream());
        }
    }

    /**
     * Start mic level monitor
     */
    startMicLevelMonitor() {
        this.micLevelInterval = setInterval(() => {
            const level = this.audioMixer.getMicLevel();
            this.elements.micLevel.style.width = `${level}%`;
        }, 50);
    }

    /**
     * Start recording
     */
    async startRecording() {
        try {
            // Switch to recording screen
            this.showScreen('recording');

            // Resume audio context (needed after user interaction)
            await this.audioMixer.resume();

            // Set up compositor
            this.compositor = new Compositor(this.elements.compositeCanvas);
            this.compositor.setup(
                this.capture.screenStream,
                this.isWebcamEnabled ? this.capture.webcamStream : null,
                {
                    webcamSize: this.webcamSize,
                    webcamEnabled: this.isWebcamEnabled
                }
            );

            // Start compositor and get video stream
            const videoStream = await this.compositor.start();

            // Get mixed audio stream
            const audioStream = this.audioMixer.getMixedStream();

            // Set up recorder
            this.recorder.setup(videoStream, audioStream);

            // Set up preview
            this.elements.recordingScreenPreview.srcObject = this.capture.screenStream;
            await this.elements.recordingScreenPreview.play();

            // Set up webcam preview overlay
            if (this.isWebcamEnabled) {
                this.elements.recordingWebcamPreview.srcObject = this.capture.webcamStream;
                await this.elements.recordingWebcamPreview.play();
                this.elements.draggableWebcam.style.display = 'block';
                this.updateWebcamOverlaySize();
            } else {
                this.elements.draggableWebcam.style.display = 'none';
            }

            // Start recording
            this.recorder.start();

            // Start timer
            this.startTimer();

        } catch (error) {
            console.error('Failed to start recording:', error);
            alert('Failed to start recording. Please try again.');
            this.showScreen('setup');
        }
    }

    /**
     * Set up webcam drag functionality
     */
    setupWebcamDrag() {
        const webcam = this.elements.draggableWebcam;
        let isDragging = false;
        let startX, startY, initialX, initialY;

        webcam.addEventListener('mousedown', (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            const rect = webcam.getBoundingClientRect();
            initialX = rect.left;
            initialY = rect.top;
            webcam.style.cursor = 'grabbing';
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;

            const deltaX = e.clientX - startX;
            const deltaY = e.clientY - startY;

            const newX = initialX + deltaX;
            const newY = initialY + deltaY;

            // Constrain to viewport
            const maxX = window.innerWidth - webcam.offsetWidth;
            const maxY = window.innerHeight - webcam.offsetHeight - 80; // Account for controls

            webcam.style.left = `${Math.max(0, Math.min(maxX, newX))}px`;
            webcam.style.top = `${Math.max(0, Math.min(maxY, newY))}px`;
            webcam.style.right = 'auto';
            webcam.style.bottom = 'auto';

            // Update compositor position
            if (this.compositor) {
                const container = this.elements.recordingPreviewContainer;
                const containerRect = container.getBoundingClientRect();
                const webcamRect = webcam.getBoundingClientRect();

                const relX = webcamRect.left - containerRect.left;
                const relY = webcamRect.top - containerRect.top;

                const canvasCoords = this.compositor.previewToCanvasCoords(relX, relY, container);
                this.compositor.setWebcamPosition(canvasCoords.x, canvasCoords.y);
            }
        });

        document.addEventListener('mouseup', () => {
            isDragging = false;
            webcam.style.cursor = 'grab';
        });
    }

    /**
     * Update webcam overlay size to match settings
     */
    updateWebcamOverlaySize() {
        const webcamRing = this.elements.draggableWebcam.querySelector('.webcam-ring');
        webcamRing.style.width = `${this.webcamSize}px`;
        webcamRing.style.height = `${this.webcamSize}px`;
    }

    /**
     * Toggle pause/resume
     */
    togglePause() {
        if (this.recorder.isPaused()) {
            this.recorder.resume();
            this.elements.pauseBtn.querySelector('.pause-icon').classList.remove('hidden');
            this.elements.pauseBtn.querySelector('.resume-icon').classList.add('hidden');
            this.elements.recordingIndicator.classList.remove('paused');
        } else {
            this.recorder.pause();
            this.elements.pauseBtn.querySelector('.pause-icon').classList.add('hidden');
            this.elements.pauseBtn.querySelector('.resume-icon').classList.remove('hidden');
            this.elements.recordingIndicator.classList.add('paused');
        }
    }

    /**
     * Stop recording
     */
    async stopRecording() {
        try {
            // Stop timer
            this.stopTimer();

            // Stop recorder and get blob
            this.recordedBlob = await this.recorder.stop();

            // Stop compositor
            if (this.compositor) {
                this.compositor.stop();
                this.compositor = null;
            }

            // Stop all captures
            this.capture.stopAll();

            // Go to trim screen
            this.showScreen('trim');
            this.initTrimmer();

        } catch (error) {
            console.error('Failed to stop recording:', error);
        }
    }

    /**
     * Handle screen share ended by user
     */
    async handleScreenShareEnded() {
        if (this.recorder.isRecording() || this.recorder.isPaused()) {
            await this.stopRecording();
        } else {
            this.showScreen('setup');
            this.resetSetupScreen();
        }
    }

    /**
     * Start recording timer
     */
    startTimer() {
        this.timerInterval = setInterval(() => {
            const elapsed = this.recorder.getElapsedTime();
            this.elements.recordingTime.textContent = Recorder.formatTime(elapsed);
        }, 100);
    }

    /**
     * Stop recording timer
     */
    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    /**
     * Initialize trimmer with recorded video
     */
    initTrimmer() {
        this.trimmer = new Trimmer(
            this.elements.trimVideo,
            this.elements.timeline
        );
        this.trimmer.onSegmentsChange = () => this.updateClearCutsVisibility();
        this.trimmer.loadVideo(this.recordedBlob);
        this.updateClearCutsVisibility();
    }

    /**
     * Toggle trim video playback
     */
    toggleTrimPlayback() {
        if (this.trimmer) {
            this.trimmer.togglePlayback();
        }
    }

    /**
     * Add a split at the current playhead position
     */
    addSplit() {
        if (this.trimmer) {
            this.trimmer.addSplitAtPlayhead();
            this.updateClearCutsVisibility();
        }
    }

    /**
     * Clear all cuts/splits
     */
    clearCuts() {
        if (this.trimmer) {
            this.trimmer.clearSplits();
            this.updateClearCutsVisibility();
        }
    }

    /**
     * Show/hide the Clear Cuts button based on whether splits exist
     */
    updateClearCutsVisibility() {
        if (this.trimmer && this.trimmer.hasSplits()) {
            this.elements.clearCutsBtn.classList.remove('hidden');
        } else {
            this.elements.clearCutsBtn.classList.add('hidden');
        }
    }

    /**
     * Update trim play button state
     */
    updateTrimPlayButton(isPlaying) {
        const playIcon = this.elements.trimPlayBtn.querySelector('.play-icon');
        const pauseIcon = this.elements.trimPlayBtn.querySelector('.pause-icon');

        if (isPlaying) {
            playIcon.classList.add('hidden');
            pauseIcon.classList.remove('hidden');
        } else {
            playIcon.classList.remove('hidden');
            pauseIcon.classList.add('hidden');
        }
    }

    /**
     * Skip trimming and export directly
     */
    async skipTrim() {
        await this.exportVideo(0, null);
    }

    /**
     * Apply trim and export
     */
    async applyTrim() {
        if (this.trimmer.hasSplits() && this.trimmer.disabledSegments.size > 0) {
            // Multi-segment export: pass enabled segments
            const segments = this.trimmer.getEnabledSegments();
            await this.exportVideo(null, null, segments);
        } else {
            // Simple trim: head/tail only
            const { start, end } = this.trimmer.getTrimValues();
            await this.exportVideo(start, end);
        }
    }

    /**
     * Export video to MP4
     */
    async exportVideo(trimStart, trimEnd, segments = null) {
        console.log('Starting export, trimStart:', trimStart, 'trimEnd:', trimEnd, 'segments:', segments);
        console.log('Recorded blob:', this.recordedBlob);

        this.showScreen('export');

        // Reset progress UI
        this.elements.exportProgressFill.style.width = '0%';
        this.elements.exportProgressText.textContent = '0%';
        this.elements.exportStatus.textContent = 'Preparing video...';
        this.elements.exportComplete.classList.add('hidden');
        document.querySelector('.export-progress').classList.remove('hidden');

        // Check if we have a recording
        if (!this.recordedBlob) {
            console.error('No recorded blob available');
            this.elements.exportStatus.textContent = 'No recording found.';
            return;
        }

        try {
            // Set up progress callback
            this.exporter.onProgress = (progress) => {
                this.elements.exportProgressFill.style.width = `${progress}%`;
                this.elements.exportProgressText.textContent = `${progress}%`;

                if (progress < 30) {
                    this.elements.exportStatus.textContent = 'Analyzing video...';
                } else if (progress < 70) {
                    this.elements.exportStatus.textContent = 'Encoding video...';
                } else {
                    this.elements.exportStatus.textContent = 'Finalizing...';
                }
            };

            // Export to MP4 (or WebM if FFmpeg unavailable)
            const exportedBlob = await this.exporter.exportToMP4(this.recordedBlob, {
                trimStart,
                trimEnd,
                segments,
                quality: 'high'
            });

            // Store for download
            this.exportedBlob = exportedBlob;

            // Check if we got MP4 or WebM (fallback)
            const isWebM = exportedBlob.type === 'video/webm' || this.exporter.loadFailed;
            this.exportFormat = isWebM ? 'webm' : 'mp4';

            // Show complete UI
            document.querySelector('.export-progress').classList.add('hidden');
            this.elements.exportComplete.classList.remove('hidden');

            // Update UI based on format
            const downloadBtn = this.elements.downloadBtn;
            if (isWebM) {
                downloadBtn.querySelector('.btn-content').innerHTML = `
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7,10 12,15 17,10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                    Download WebM
                `;
                this.elements.exportFileInfo.textContent =
                    `File size: ${Exporter.formatFileSize(exportedBlob.size)} (WebM format - works with YouTube)`;
            } else {
                this.elements.exportFileInfo.textContent =
                    `File size: ${Exporter.formatFileSize(exportedBlob.size)}`;
            }

        } catch (error) {
            console.error('Export failed:', error);
            // Offer to download the original recording
            this.exportedBlob = this.recordedBlob;
            this.exportFormat = 'webm';

            document.querySelector('.export-progress').classList.add('hidden');
            this.elements.exportComplete.classList.remove('hidden');
            this.elements.downloadBtn.querySelector('.btn-content').innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7,10 12,15 17,10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                Download WebM
            `;
            this.elements.exportFileInfo.textContent =
                `File size: ${Exporter.formatFileSize(this.recordedBlob.size)} (Original recording)`;
        }
    }

    /**
     * Download the exported video
     */
    downloadVideo() {
        if (this.exportedBlob) {
            const ext = this.exportFormat || 'mp4';
            const filename = Exporter.generateFilename().replace('.mp4', `.${ext}`);
            Exporter.downloadBlob(this.exportedBlob, filename);
        }
    }

    /**
     * Start a new recording
     */
    newRecording() {
        // Clean up
        if (this.trimmer) {
            this.trimmer.destroy();
            this.trimmer = null;
        }

        this.recordedBlob = null;
        this.exportedBlob = null;

        // Reset and go to setup
        this.resetSetupScreen();
        this.showScreen('setup');

        // Re-populate devices
        this.populateDevices();
    }

    /**
     * Reset setup screen state
     */
    resetSetupScreen() {
        this.elements.screenPreviewContainer.classList.add('hidden');
        this.elements.selectScreenBtn.style.display = '';
        this.elements.startRecordingBtn.disabled = true;
        this.elements.screenPreview.srcObject = null;
    }

    /**
     * Show a specific screen
     */
    showScreen(screenName) {
        Object.values(this.screens).forEach(screen => {
            screen.classList.remove('active');
        });

        if (this.screens[screenName]) {
            this.screens[screenName].classList.add('active');
        }
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
});
