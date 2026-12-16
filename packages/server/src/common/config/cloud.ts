import { registerAs } from '@nestjs/config';

export enum DeploymentMode {
  SelfHosted = 'SELF_HOSTED',
  Cloud = 'CLOUD',
}

/** Only an explicit Cloud deployment uses Bigcapital's hosted billing. */
function cloudConfig() {
  const deploymentMode =
    process.env.DEPLOYMENT_MODE?.trim().toUpperCase() === DeploymentMode.Cloud
      ? DeploymentMode.Cloud
      : DeploymentMode.SelfHosted;

  return {
    deploymentMode,
    hostedOnCloud: deploymentMode === DeploymentMode.Cloud,
  };
}

export default registerAs('cloud', cloudConfig);
