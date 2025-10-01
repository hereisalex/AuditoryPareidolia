# Auditory Pareidolia Experiment

An interactive web experiment exploring the fascinating phenomenon of auditory pareidolia - when our brains perceive words or speech in ambiguous sounds.

## 🎧 What is Auditory Pareidolia?

Auditory pareidolia is the tendency to interpret random sounds as familiar words or phrases. This experiment lets you experience this phenomenon firsthand by playing ambiguous sounds and recording what you think you hear.

## ✨ Features

- **Random Sound Playback**: Each session starts with a different sound from our curated collection
- **10-Second Segments**: Focused listening with random start points for variety
- **Interactive Controls**: Play, pause, stop, seek, and volume controls
- **Speech-Bias Filter**: Optional audio processing to enhance speech-like frequencies
- **Session History**: Track your responses and export them
- **Keyboard Shortcuts**: Space (play/pause), N (next), S (stop), arrows (seek)
- **Freesound Integration**: Optional API token for expanded sound library

## 🚀 Quick Start

### Local Development
```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Open http://localhost:3000
```

### Production Build
```bash
# Create optimized build
npm run build

# Serve production build
npm run serve
```

## 🛠 Deployment

### Option 1: Static Hosting (Recommended)
1. Run `npm run deploy` to create optimized build in `dist/` folder
2. Upload contents of `dist/` to your web server
3. Ensure your server serves `index.html` for all routes (SPA routing)

### Option 2: Netlify
```bash
# Build and deploy to Netlify
npm run deploy
netlify deploy --prod --dir=dist
```

### Option 3: Vercel
```bash
# Deploy to Vercel
npm run deploy
vercel --prod dist
```

## 🎵 Sound Sources

The experiment uses:
- **MDN Examples**: CORS-friendly CC0 samples from Mozilla Developer Network
- **Freesound API**: Optional integration for expanded CC0 sound library
- **Random Segments**: Each sound plays a random 10-second segment for variety

## 🔧 Configuration

### Analytics
Replace `GA_MEASUREMENT_ID` in `index.html` with your Google Analytics tracking ID.

### Freesound API
1. Get a free API token from [Freesound.org](https://freesound.org/apiv2/apply/)
2. Paste the token in the intro overlay before starting

## 📱 Browser Support

- Chrome 66+
- Firefox 60+
- Safari 11.1+
- Edge 79+

Requires Web Audio API support for full functionality.

## 🧠 The Science

Auditory pareidolia affects roughly 5-15% of people at some point in their lives. This experiment helps researchers understand:

- How different people interpret the same ambiguous sounds
- The role of expectation and context in auditory perception
- Individual differences in speech perception

## 📊 Data Collection

The experiment collects:
- User responses (what words they heard)
- Sound metadata (title, source, URL)
- Session timestamps
- Optional: anonymized usage analytics

All data is stored locally in the browser and can be exported via the History feature.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details.

## 🔗 Links

- **Live Demo**: [auditorypareidolia.com](https://auditorypareidolia.com)
- **Research Background**: [NCBI Hallucination Overview](https://www.ncbi.nlm.nih.gov/books/NBK557633/)
- **Freesound API**: [freesound.org/apiv2/apply/](https://freesound.org/apiv2/apply/)

---

Built with ❤️ for exploring the fascinating world of auditory perception.
