// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from '@openzeppelin/contracts/token/ERC20/ERC20.sol';

/// @notice Candidate fixed-supply ERC-20, not a bonding curve or a security-reviewed release.
/// @dev Exactly one constructor mint. No owner, upgrade, tax, pause, blacklist or further mint API.
contract RiftFixedSupplyToken is ERC20 {
    uint256 public constant MAX_SUPPLY = 1_000_000_000_000 * 1e18;
    bytes32 public immutable identityHash;

    constructor(string memory name_, string memory symbol_, uint256 supply_, address recipient_, bytes32 identityHash_)
        ERC20(name_, symbol_)
    {
        require(bytes(name_).length > 0 && bytes(name_).length <= 32, 'Invalid name bytes');
        bytes memory symbolBytes = bytes(symbol_);
        require(symbolBytes.length > 0 && symbolBytes.length <= 10, 'Invalid symbol length');
        for (uint256 i; i < symbolBytes.length; ++i) {
            bytes1 c = symbolBytes[i];
            require((c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39), 'Invalid symbol');
        }
        require(supply_ > 0 && supply_ <= MAX_SUPPLY, 'Invalid fixed supply');
        require(recipient_ != address(0), 'Invalid recipient');
        require(identityHash_ != bytes32(0), 'Identity commitment required');
        identityHash = identityHash_;
        _mint(recipient_, supply_);
    }
}
