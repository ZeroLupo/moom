/**
 * Capture - Handles screen, webcam, and audio capture
 */
class Capture {
    constructor() {
        this.screenStream = null;
        this.webcamStream = null;
        this.micStream = null;
        this.devices = {
            webcams: [],
            microphones: []
        };
    }

    /**
     * Enumerate available media devices
     * @returns {Promise<Object>} Lists of available webcams and microphones
     */
    async enumerateDevices() {
        try {
            // Request permissions first to get device labels
            await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
                .then(stream => {
                    stream.getTracks().forEach(track => track.stop());
                });
        } catch (e) {
            console.log('Initial permission request failed:', e);
        }

        const devices = await navigator.mediaDevices.enumerateDevices();

        this.devices.webcams = devices
            .filter(d => d.kind === 'videoinput')
            .map(d => ({
                deviceId: d.deviceId,
                label: d.label || `Camera ${this.devices.webcams.length + 1}`
            }));

        this.devices.microphones = devices
            .filter(d => d.kind === 'audioinput')
            .map(d => ({
                deviceId: d.deviceId,
                label: d.label || `Microphone ${this.devices.microphones.length + 1}`
            }));

        return this.devices;
    }

    /**
     * Start screen capture with optional system audio
     * @param {boolean} captureSystemAudio - Whether to capture system/tab audio
     * @returns {Promise<MediaStream>} The screen capture stream
     */
    async startScreenCapture(captureSystemAudio = true) {
        try {
            const constraints = {
                video: {
                    cursor: 'always',
                    displaySurface: 'monitor'
                },
                audio: captureSystemAudio ? {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                } : false,
                preferCurrentTab: false,
                selfBrowserSurface: 'exclude',
                systemAudio: captureSystemAudio ? 'include' : 'exclude'
            };

            this.screenStream = await navigator.mediaDevices.getDisplayMedia(constraints);

            // Handle stream ending (user clicks stop sharing)
            this.screenStream.getVideoTracks()[0].onended = () => {
                window.dispatchEvent(new CustomEvent('screenshare-ended'));
            };

            return this.screenStream;
        } catch (error) {
            console.error('Screen capture error:', error);
            throw error;
        }
    }

    /**
     * Start webcam capture
     * @param {string} deviceId - The webcam device ID
     * @param {number} width - Desired width
     * @param {number} height - Desired height
     * @returns {Promise<MediaStream>} The webcam stream
     */
    async startWebcamCapture(deviceId = null, width = 640, height = 480) {
        try {
            const constraints = {
                video: {
                    width: { ideal: width },
                    height: { ideal: height },
                    facingMode: 'user'
                },
                audio: false
            };

            if (deviceId) {
                constraints.video.deviceId = { exact: deviceId };
            }

            this.webcamStream = await navigator.mediaDevices.getUserMedia(constraints);
            return this.webcamStream;
        } catch (error) {
            console.error('Webcam capture error:', error);
            throw error;
        }
    }

    /**
     * Start microphone capture
     * @param {string} deviceId - The microphone device ID
     * @returns {Promise<MediaStream>} The microphone stream
     */
    async startMicrophoneCapture(deviceId = null) {
        try {
            const constraints = {
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                },
                video: false
            };

            if (deviceId) {
                constraints.audio.deviceId = { exact: deviceId };
            }

            this.micStream = await navigator.mediaDevices.getUserMedia(constraints);
            return this.micStream;
        } catch (error) {
            console.error('Microphone capture error:', error);
            throw error;
        }
    }

    /**
     * Get screen stream dimensions
     * @returns {Object} Width and height of the screen capture
     */
    getScreenDimensions() {
        if (!this.screenStream) return { width: 1920, height: 1080 };

        const videoTrack = this.screenStream.getVideoTracks()[0];
        const settings = videoTrack.getSettings();

        return {
            width: settings.width || 1920,
            height: settings.height || 1080
        };
    }

    /**
     * Check if screen has audio track
     * @returns {boolean}
     */
    hasSystemAudio() {
        return this.screenStream && this.screenStream.getAudioTracks().length > 0;
    }

    /**
     * Get system audio stream from screen capture
     * @returns {MediaStream|null}
     */
    getSystemAudioStream() {
        if (!this.hasSystemAudio()) return null;

        const audioTrack = this.screenStream.getAudioTracks()[0];
        return new MediaStream([audioTrack]);
    }

    /**
     * Stop screen capture
     */
    stopScreenCapture() {
        if (this.screenStream) {
            this.screenStream.getTracks().forEach(track => track.stop());
            this.screenStream = null;
        }
    }

    /**
     * Stop webcam capture
     */
    stopWebcamCapture() {
        if (this.webcamStream) {
            this.webcamStream.getTracks().forEach(track => track.stop());
            this.webcamStream = null;
        }
    }

    /**
     * Stop microphone capture
     */
    stopMicrophoneCapture() {
        if (this.micStream) {
            this.micStream.getTracks().forEach(track => track.stop());
            this.micStream = null;
        }
    }

    /**
     * Stop all captures
     */
    stopAll() {
        this.stopScreenCapture();
        this.stopWebcamCapture();
        this.stopMicrophoneCapture();
    }
}

// Export as global
window.Capture = Capture;
