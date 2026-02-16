/**
 * Recorder - Wraps MediaRecorder API for recording composited video with audio
 */
class Recorder {
    constructor() {
        this.mediaRecorder = null;
        this.recordedChunks = [];
        this.state = 'inactive'; // inactive, recording, paused
        this.startTime = 0;
        this.pausedTime = 0;
        this.pauseStartTime = 0;

        // Callbacks
        this.onStateChange = null;
        this.onDataAvailable = null;
        this.onError = null;
    }

    /**
     * Get supported MIME type for recording
     * @returns {string} The best supported MIME type
     */
    static getSupportedMimeType() {
        const types = [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=h264,opus',
            'video/webm',
            'video/mp4'
        ];

        for (const type of types) {
            if (MediaRecorder.isTypeSupported(type)) {
                return type;
            }
        }

        return 'video/webm';
    }

    /**
     * Initialize the recorder with streams
     * @param {MediaStream} videoStream - The composited video stream
     * @param {MediaStream} audioStream - The mixed audio stream
     * @param {Object} options - Recording options
     */
    setup(videoStream, audioStream, options = {}) {
        // Combine video and audio into a single stream
        const tracks = [
            ...videoStream.getVideoTracks()
        ];

        if (audioStream && audioStream.getAudioTracks().length > 0) {
            tracks.push(...audioStream.getAudioTracks());
        }

        const combinedStream = new MediaStream(tracks);

        // Configure MediaRecorder
        const mimeType = Recorder.getSupportedMimeType();
        const recorderOptions = {
            mimeType,
            videoBitsPerSecond: options.videoBitrate || 8000000, // 8 Mbps default
            audioBitsPerSecond: options.audioBitrate || 128000   // 128 kbps default
        };

        this.mediaRecorder = new MediaRecorder(combinedStream, recorderOptions);

        // Event handlers
        this.mediaRecorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
                this.recordedChunks.push(event.data);
                if (this.onDataAvailable) {
                    this.onDataAvailable(event.data);
                }
            }
        };

        this.mediaRecorder.onerror = (event) => {
            console.error('MediaRecorder error:', event.error);
            if (this.onError) {
                this.onError(event.error);
            }
        };

        this.mediaRecorder.onstop = () => {
            this.state = 'inactive';
            if (this.onStateChange) {
                this.onStateChange('inactive');
            }
        };

        console.log('Recorder initialized with MIME type:', mimeType);
    }

    /**
     * Start recording
     * @param {number} timeslice - How often to emit data (ms), default 1000
     */
    start(timeslice = 1000) {
        if (!this.mediaRecorder) {
            throw new Error('Recorder not initialized. Call setup() first.');
        }

        this.recordedChunks = [];
        this.startTime = Date.now();
        this.pausedTime = 0;
        this.pauseStartTime = 0;

        this.mediaRecorder.start(timeslice);
        this.state = 'recording';

        if (this.onStateChange) {
            this.onStateChange('recording');
        }
    }

    /**
     * Pause recording
     */
    pause() {
        if (this.mediaRecorder && this.state === 'recording') {
            this.mediaRecorder.pause();
            this.pauseStartTime = Date.now();
            this.state = 'paused';

            if (this.onStateChange) {
                this.onStateChange('paused');
            }
        }
    }

    /**
     * Resume recording
     */
    resume() {
        if (this.mediaRecorder && this.state === 'paused') {
            this.pausedTime += Date.now() - this.pauseStartTime;
            this.mediaRecorder.resume();
            this.state = 'recording';

            if (this.onStateChange) {
                this.onStateChange('recording');
            }
        }
    }

    /**
     * Stop recording
     * @returns {Promise<Blob>} The recorded video as a Blob
     */
    stop() {
        return new Promise((resolve, reject) => {
            if (!this.mediaRecorder) {
                reject(new Error('Recorder not initialized'));
                return;
            }

            this.mediaRecorder.onstop = () => {
                this.state = 'inactive';

                // Create blob from recorded chunks
                const mimeType = Recorder.getSupportedMimeType();
                const blob = new Blob(this.recordedChunks, { type: mimeType });

                if (this.onStateChange) {
                    this.onStateChange('inactive');
                }

                resolve(blob);
            };

            if (this.mediaRecorder.state !== 'inactive') {
                this.mediaRecorder.stop();
            } else {
                const mimeType = Recorder.getSupportedMimeType();
                const blob = new Blob(this.recordedChunks, { type: mimeType });
                resolve(blob);
            }
        });
    }

    /**
     * Get elapsed recording time (excluding paused time)
     * @returns {number} Elapsed time in milliseconds
     */
    getElapsedTime() {
        if (this.state === 'inactive') {
            return 0;
        }

        let elapsed = Date.now() - this.startTime - this.pausedTime;

        if (this.state === 'paused') {
            elapsed -= (Date.now() - this.pauseStartTime);
        }

        return Math.max(0, elapsed);
    }

    /**
     * Format time as MM:SS or HH:MM:SS
     * @param {number} ms - Time in milliseconds
     * @returns {string} Formatted time string
     */
    static formatTime(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        if (hours > 0) {
            return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }

        return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }

    /**
     * Get current state
     * @returns {string} Current recorder state
     */
    getState() {
        return this.state;
    }

    /**
     * Check if recording
     * @returns {boolean}
     */
    isRecording() {
        return this.state === 'recording';
    }

    /**
     * Check if paused
     * @returns {boolean}
     */
    isPaused() {
        return this.state === 'paused';
    }

    /**
     * Destroy the recorder
     */
    destroy() {
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
            this.mediaRecorder.stop();
        }

        this.mediaRecorder = null;
        this.recordedChunks = [];
        this.state = 'inactive';
    }
}

// Export as global
window.Recorder = Recorder;
