import { registerAs } from '@nestjs/config';
import {
  DeploymentMode,
  isCloudDeployment,
  isSelfHostedDeployment,
} from '@/utils/deployment';

export { DeploymentMode };

/**
 * Exposes the deployment mode and its flags through the Nest configuration registry.
 */
function cloudConfig() {
  const isCloud = isCloudDeployment();

  return {
    deploymentMode: isCloud ? DeploymentMode.Cloud : DeploymentMode.SelfHosted,
    isCloud,
    isSelfHosted: isSelfHostedDeployment(),
  };
}

export default registerAs('cloud', cloudConfig);
