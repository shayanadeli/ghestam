import 'package:flutter/foundation.dart';

/// Shared selected-tab state so notification taps can route to Dashboard.
class HomeTabController extends ChangeNotifier {
  int _index = 0;

  int get index => _index;

  void select(int index) {
    if (index == _index || index < 0 || index > 3) return;
    _index = index;
    notifyListeners();
  }
}
