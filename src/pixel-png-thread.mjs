// The thread that draws one picture and ends (pixelPngApart, pixel-png.mjs).
import { parentPort, workerData } from "node:worker_threads";
import { pixelPng } from "./pixel-png.mjs";

const drawn = pixelPng(workerData.png, workerData.limits);
parentPort.postMessage(drawn && { bytes: drawn.bytes, width: drawn.width, height: drawn.height });
