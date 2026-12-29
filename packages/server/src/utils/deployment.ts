export enum DeploymentMode {
  SelfHosted = 'SELF_HOSTED',
  Cloud = 'CLOUD',
}

/**
 * Only an explicit Cloud deployment uses Bigcapital's hosted billing.
 */
export function isCloudDeployment(): boolean {
  return (
    process.env.DEPLOYMENT_MODE?.trim().toUpperCase() === DeploymentMode.Cloud
  );
}

/**
 * Missing and unrecognized deployment modes default to self-hosted.
 */
export function isSelfHostedDeployment(): boolean {
  return !isCloudDeployment();
}
