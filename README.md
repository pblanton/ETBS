# ETBS
End Times Bible Study

## Building

```sh
cd src
npm install
npm run build
```

The build (and `npm start`, for local development) first downloads the
study's video content from this repo's GitHub Releases — several
gigabytes, so the first run takes a while. Every later run checks each
file's checksum against `scripts/content-manifest.json` and skips
anything already in place, so re-running the build doesn't re-download
anything.

The built app lands in `src/dist/` and depends on `src/Content/`
sitting next to it — see `src/README.txt` for how to run it afterward.
