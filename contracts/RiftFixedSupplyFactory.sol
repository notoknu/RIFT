// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {RiftFixedSupplyToken} from './RiftFixedSupplyToken.sol';

/// @notice Candidate permissionless fixed-supply creation. Not an admitted production factory.
/// @dev Nonpayable, no platform fee, custody, owner or upgrade path. Entire initial supply goes to caller.
contract RiftFixedSupplyFactory {
    struct Config {
        string name;
        string symbol;
        uint256 supply;
        bytes32 identityHash;
    }

    uint256 public constant TEMPLATE_VERSION = 1;
    mapping(address => address) public creatorOf;
    mapping(address => bytes32) public configurationOf;
    uint256 public tokenCount;

    event TokenCreated(address indexed token, address indexed creator, bytes32 indexed configurationHash, uint256 supply, bytes32 identityHash, uint256 templateVersion);

    function configurationHash(address creator, Config calldata config) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), creator, config.name, config.symbol, config.supply, config.identityHash));
    }

    function create(Config calldata config) external returns (address token) {
        bytes32 commitment = configurationHash(msg.sender, config);
        token = address(new RiftFixedSupplyToken(config.name, config.symbol, config.supply, msg.sender, config.identityHash));
        creatorOf[token] = msg.sender;
        configurationOf[token] = commitment;
        ++tokenCount;
        emit TokenCreated(token, msg.sender, commitment, config.supply, config.identityHash, TEMPLATE_VERSION);
    }
}
