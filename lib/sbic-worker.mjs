import {parentPort,workerData} from 'node:worker_threads';
import {trainAndBenchmark} from './sbic.mjs';
try{parentPort.postMessage({ok:true,...trainAndBenchmark(Buffer.from(workerData.hex,'hex'),workerData.epochs)})}catch(e){parentPort.postMessage({ok:false,error:e.message})}
