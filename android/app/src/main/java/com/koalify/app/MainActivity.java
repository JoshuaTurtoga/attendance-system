package com.koalify.app;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int barColor = Color.parseColor("#FAFAFA");
        EdgeToEdge.enable(
            this,
            SystemBarStyle.light(barColor, barColor),
            SystemBarStyle.light(barColor, barColor)
        );
        getWindow().getDecorView().setBackgroundColor(barColor);
    }
}
