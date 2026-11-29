declare module 'swagger-ui-dist/swagger-ui-bundle.js' {
  interface SwaggerOptions {
    domNode: HTMLElement;
    url: string;
    persistAuthorization: boolean;
    validatorUrl: null;
    requestInterceptor: (request: RequestInit) => RequestInit;
  }
  export default function SwaggerUI(options: SwaggerOptions): void;
}
