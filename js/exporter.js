/**
 * Exporter - Handles video export using FFmpeg.wasm
 * Converts WebM to MP4 and handles trimming
 */
class Exporter {
    constructor() {
        this.ffmpeg = null;
        this.loaded = false;
        this.loadFailed = false;
        this.onProgress = null;
        this.onLog = null;
    }

    /**
     * Load FFmpeg.wasm
     */
    async load() {
        if (this.loaded) return true;
        if (this.loadFailed) return false;

        try {
            // Check if SharedArrayBuffer is available (required for FFmpeg.wasm)
            if (typeof SharedArrayBuffer === 'undefined') {
                console.warn('SharedArrayBuffer not available. FFmpeg requires special server headers.');
                console.warn('Add these headers to your server:');
                console.warn('  Cross-Origin-Opener-Policy: same-origin');
                console.warn('  Cross-Origin-Embedder-Policy: require-corp');
                this.loadFailed = true;
                return false;
            }

            // Load FFmpeg from CDN
            const { FFmpeg } = await import('https://esm.sh/@ffmpeg/ffmpeg@0.12.7');
            const { toBlobURL } = await import('https://esm.sh/@ffmpeg/util@0.12.1');

            this.ffmpeg = new FFmpeg();

            // Set up progress handler
            this.ffmpeg.on('progress', ({ progress }) => {
                if (this.onProgress) {
                    this.onProgress(Math.round(progress * 100));
                }
            });

            // Set up log handler
            this.ffmpeg.on('log', ({ message }) => {
                console.log('FFmpeg:', message);
                if (this.onLog) {
                    this.onLog(message);
                }
            });

            // Load FFmpeg core
            const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
            await this.ffmpeg.load({
                coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
                wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm')
            });

            this.loaded = true;
            console.log('FFmpeg loaded successfully');
            return true;
        } catch (error) {
            console.error('Failed to load FFmpeg:', error);
            this.loadFailed = true;
            return false;
        }
    }

    /**
     * Export video to MP4
     * @param {Blob} inputBlob - The input video blob (WebM)
     * @param {Object} options - Export options
     * @returns {Promise<Blob>} The exported MP4 blob (or WebM if FFmpeg unavailable)
     */
    async exportToMP4(inputBlob, options = {}) {
        console.log('exportToMP4 called, inputBlob size:', inputBlob?.size);

        // Validate input
        if (!inputBlob || inputBlob.size === 0) {
            console.error('Invalid input blob');
            throw new Error('No video data to export');
        }

        let loadSuccess = false;
        try {
            loadSuccess = await this.load();
        } catch (e) {
            console.error('FFmpeg load threw:', e);
            loadSuccess = false;
        }

        // If FFmpeg failed to load, return the original WebM
        if (!loadSuccess) {
            console.log('FFmpeg not available, returning original WebM');
            if (this.onProgress) {
                this.onProgress(100);
            }
            // Return original blob (WebM format - still works for YouTube)
            return inputBlob;
        }

        const {
            trimStart = 0,
            trimEnd = null,
            segments = null,
            quality = 'high' // 'high', 'medium', 'low'
        } = options;

        try {
            // Write input file
            console.log('Writing input file...');
            const inputData = new Uint8Array(await inputBlob.arrayBuffer());
            await this.ffmpeg.writeFile('input.webm', inputData);

            // Build FFmpeg command
            const args = ['-i', 'input.webm'];

            // Multi-segment mode: use trim+concat filter
            if (segments && segments.length > 1) {
                const filterParts = [];
                const concatInputs = [];

                segments.forEach((seg, i) => {
                    filterParts.push(
                        `[0:v]trim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},setpts=PTS-STARTPTS[v${i}]`
                    );
                    filterParts.push(
                        `[0:a]atrim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`
                    );
                    concatInputs.push(`[v${i}][a${i}]`);
                });

                filterParts.push(
                    `${concatInputs.join('')}concat=n=${segments.length}:v=1:a=1[outv][outa]`
                );

                args.push('-filter_complex', filterParts.join(';'));
                args.push('-map', '[outv]', '-map', '[outa]');
            } else if (segments && segments.length === 1) {
                // Single segment: simple trim
                if (segments[0].start > 0) {
                    args.push('-ss', segments[0].start.toString());
                }
                args.push('-t', (segments[0].end - segments[0].start).toString());
            } else {
                // Legacy: simple start/end trim
                if (trimStart > 0) {
                    args.push('-ss', trimStart.toString());
                }
                if (trimEnd !== null) {
                    args.push('-t', (trimEnd - trimStart).toString());
                }
            }

            // Video codec settings optimized for YouTube
            args.push(
                '-c:v', 'libx264',
                '-preset', 'medium',
                '-profile:v', 'high',
                '-level', '4.0'
            );

            // Quality settings
            switch (quality) {
                case 'high':
                    args.push('-crf', '18');
                    break;
                case 'medium':
                    args.push('-crf', '23');
                    break;
                case 'low':
                    args.push('-crf', '28');
                    break;
                default:
                    args.push('-crf', '23');
            }

            // Audio codec settings
            args.push(
                '-c:a', 'aac',
                '-b:a', '192k',
                '-ar', '48000'
            );

            // Pixel format for compatibility
            args.push('-pix_fmt', 'yuv420p');

            // Faststart for web playback
            args.push('-movflags', '+faststart');

            // Output file
            args.push('output.mp4');

            console.log('FFmpeg args:', args.join(' '));

            // Run FFmpeg
            await this.ffmpeg.exec(args);

            // Read output file
            console.log('Reading output file...');
            const outputData = await this.ffmpeg.readFile('output.mp4');
            const outputBlob = new Blob([outputData], { type: 'video/mp4' });

            // Clean up
            await this.ffmpeg.deleteFile('input.webm');
            await this.ffmpeg.deleteFile('output.mp4');

            console.log('Export complete, output size:', outputBlob.size);
            return outputBlob;

        } catch (encodeError) {
            console.error('FFmpeg encoding failed:', encodeError);
            console.log('Returning original WebM as fallback');
            if (this.onProgress) {
                this.onProgress(100);
            }
            return inputBlob;
        }
    }

    /**
     * Quick export without transcoding (if input is already MP4 compatible)
     * Just handles trimming
     * @param {Blob} inputBlob
     * @param {number} trimStart
     * @param {number} trimEnd
     * @returns {Promise<Blob>}
     */
    async quickTrim(inputBlob, trimStart, trimEnd) {
        if (!this.loaded) {
            await this.load();
        }

        const inputData = new Uint8Array(await inputBlob.arrayBuffer());
        await this.ffmpeg.writeFile('input.webm', inputData);

        const args = [
            '-i', 'input.webm',
            '-ss', trimStart.toString(),
            '-t', (trimEnd - trimStart).toString(),
            '-c', 'copy', // Copy without re-encoding
            'output.webm'
        ];

        await this.ffmpeg.exec(args);

        const outputData = await this.ffmpeg.readFile('output.webm');
        const outputBlob = new Blob([outputData], { type: 'video/webm' });

        await this.ffmpeg.deleteFile('input.webm');
        await this.ffmpeg.deleteFile('output.webm');

        return outputBlob;
    }

    /**
     * Get video duration
     * @param {Blob} blob
     * @returns {Promise<number>} Duration in seconds
     */
    async getDuration(blob) {
        return new Promise((resolve) => {
            const video = document.createElement('video');
            video.preload = 'metadata';
            video.src = URL.createObjectURL(blob);

            video.onloadedmetadata = () => {
                URL.revokeObjectURL(video.src);
                resolve(video.duration);
            };

            video.onerror = () => {
                URL.revokeObjectURL(video.src);
                resolve(0);
            };
        });
    }

    /**
     * Estimate output file size
     * @param {number} duration - Duration in seconds
     * @param {string} quality - Quality preset
     * @returns {number} Estimated size in bytes
     */
    estimateFileSize(duration, quality = 'medium') {
        // Rough estimates based on typical bitrates
        const bitrates = {
            high: 12000000,   // ~12 Mbps
            medium: 8000000,  // ~8 Mbps
            low: 4000000      // ~4 Mbps
        };

        const bitrate = bitrates[quality] || bitrates.medium;
        return Math.round((duration * bitrate) / 8);
    }

    /**
     * Format file size for display
     * @param {number} bytes
     * @returns {string}
     */
    static formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';

        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));

        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    /**
     * Download blob as file
     * @param {Blob} blob
     * @param {string} filename
     */
    static downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    /**
     * Generate filename with timestamp
     * @returns {string}
     */
    static generateFilename() {
        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/[:.]/g, '-')
            .replace('T', '_')
            .slice(0, 19);
        return `recording_${timestamp}.mp4`;
    }
}

// Export as global
window.Exporter = Exporter;
