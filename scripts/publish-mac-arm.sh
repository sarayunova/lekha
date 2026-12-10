#!/bin/bash

set -e

# Create folder for the publish build
cd ../
rm -rf build_publish
mkdir build_publish
cd build_publish

# Clone and cd into lekha
git clone https://github.com/sarayunova/lekha --depth 1
cd lekha

# Install Dependencies
yarn install

# Set .env and build
export GH_TOKEN=$GH_TOKEN &&
  export CSC_IDENTITY_AUTO_DISCOVERY=true &&
  export APPLE_ID=$APPLE_ID &&
  export APPLE_TEAM_ID=$APPLE_TEAM_ID &&
  export APPLE_APP_SPECIFIC_PASSWORD=$APPLE_APP_SPECIFIC_PASSWORD &&
  yarn build --mac --publish=always
