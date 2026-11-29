import { nodeConfiguration } from './node-configuration.ts';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';

const config = nodeConfiguration();
const endpoint = config.telemetry?.replace(/\/$/, '');
const batch = {
  maxQueueSize: 512,
  maxExportBatchSize: 128,
  scheduledDelayMillis: 1000,
};
export const telemetry = endpoint
  ? new NodeSDK({
      autoDetectResources: false,
      resource: resourceFromAttributes({
        'service.name': 'customer-bff',
        'service.version': '1.0.0',
        'deployment.environment.name': config.environment,
      }),
      spanProcessors: [
        new BatchSpanProcessor({
          exporter: new OTLPTraceExporter({
            url: endpoint + '/v1/traces',
            timeoutMillis: 2000,
          }),
          ...batch,
        }),
      ],
      logRecordProcessors: [
        new BatchLogRecordProcessor({
          exporter: new OTLPLogExporter({
            url: endpoint + '/v1/logs',
            timeoutMillis: 2000,
          }),
          ...batch,
        }),
      ],
      metricReaders: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter({
            url: endpoint + '/v1/metrics',
            timeoutMillis: 2000,
          }),
          exportIntervalMillis: 3000,
          exportTimeoutMillis: 2000,
        }),
      ],
    })
  : undefined;
telemetry?.start();
