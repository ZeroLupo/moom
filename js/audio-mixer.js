/**
 * AudioMixer - Handles mixing multiple audio streams
 * Combines microphone and system (tab) audio into a single stream
 */
class AudioMixer {
    constructor() {
        this.audioContext = null;
        this.destination = null;
        this.sources = [];
        this.analyser = null;
        this.micGain = null;
        this.systemGain = null;
    }

    /**
     * Initialize the audio context and destination
     */
    init() {
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        this.destination = this.audioContext.createMediaStreamDestination();

        // Create analyser for mic level visualization
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 256;

        // Create gain nodes for volume control
        this.micGain = this.audioContext.createGain();
        this.systemGain = this.audioContext.createGain();

        this.micGain.gain.value = 1.0;
        this.systemGain.gain.value = 1.0;
    }

    /**
     * Add microphone audio to the mix
     * @param {MediaStream} micStream - The microphone MediaStream
     */
    addMicrophoneStream(micStream) {
        if (!this.audioContext) this.init();

        const source = this.audioContext.createMediaStreamSource(micStream);
        source.connect(this.micGain);
        this.micGain.connect(this.analyser);
        this.micGain.connect(this.destination);

        this.sources.push({ type: 'mic', source, stream: micStream });
    }

    /**
     * Add system/tab audio to the mix
     * @param {MediaStream} systemStream - The system audio MediaStream
     */
    addSystemAudioStream(systemStream) {
        if (!this.audioContext) this.init();

        // Check if stream has audio tracks
        if (systemStream.getAudioTracks().length === 0) {
            console.log('No audio tracks in system stream');
            return;
        }

        const source = this.audioContext.createMediaStreamSource(systemStream);
        source.connect(this.systemGain);
        this.systemGain.connect(this.destination);

        this.sources.push({ type: 'system', source, stream: systemStream });
    }

    /**
     * Get the mixed audio stream
     * @returns {MediaStream} The combined audio stream
     */
    getMixedStream() {
        if (!this.destination) {
            this.init();
        }
        return this.destination.stream;
    }

    /**
     * Get current microphone level (0-100)
     * @returns {number} The current audio level
     */
    getMicLevel() {
        if (!this.analyser) return 0;

        const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteFrequencyData(dataArray);

        // Calculate average level
        const average = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        return Math.min(100, (average / 128) * 100);
    }

    /**
     * Set microphone volume
     * @param {number} volume - Volume level 0-1
     */
    setMicVolume(volume) {
        if (this.micGain) {
            this.micGain.gain.value = volume;
        }
    }

    /**
     * Set system audio volume
     * @param {number} volume - Volume level 0-1
     */
    setSystemVolume(volume) {
        if (this.systemGain) {
            this.systemGain.gain.value = volume;
        }
    }

    /**
     * Resume audio context (needed after user interaction)
     */
    async resume() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }

    /**
     * Clean up all resources
     */
    destroy() {
        this.sources.forEach(({ source }) => {
            try {
                source.disconnect();
            } catch (e) {
                // Ignore disconnect errors
            }
        });

        this.sources = [];

        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }

        this.destination = null;
        this.analyser = null;
        this.micGain = null;
        this.systemGain = null;
    }
}

// Export as global
window.AudioMixer = AudioMixer;
